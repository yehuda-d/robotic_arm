#include <Arduino.h>
#include <ArduinoJson.h>
#include <PubSubClient.h>
#include <WiFi.h>
#include <esp_timer.h>

#include "ArmCore.h"
#include "secrets.h"  // WIFI_SSID, WIFI_PASS, MQTT_HOST (כתובת המחשב שמריץ את השרת)

// קושחת הזרוע: מקבלת פקודות מהשרת ב-MQTT ומזיזה את הסרוואים.
// כל כללי הבטיחות (עצירה אחרי 300ms בלי jog, עצירה אחרי 600ms בלי שום הודעה, גבולות)
// נמצאים ב-ArmCore.h — אותו קוד כמו הזרוע המדומה בשרת.

// ---------- הגדרות ----------

#ifndef MQTT_PORT
#define MQTT_PORT 1883
#endif

const char* TOPIC_STATE = "sortarm/arm/state";
const char* TOPIC_STATUS = "sortarm/arm/status";
const char* TOPIC_CMD = "sortarm/arm/cmd";
const char* TOPIC_PING = "sortarm/arm/ping";
const char* TOPIC_LIMITS = "sortarm/arm/limits";

// סרוו SG90: אות 50Hz, פולס 544-2400 מיקרו-שניות (זהה ל-main.cpp ול-servo_test)
const int SERVO_FREQ_HZ = 50;
const int SERVO_RESOLUTION_BITS = 16;
const int SERVO_MIN_US = 544;
const int SERVO_MAX_US = 2400;

// סדר המפרקים כמו ב-ArmCore: בסיס, ימני, שמאלי, תפסנית
const int PINS[arm::JOINT_COUNT] = {19, 17, 18, 16};
const char* NAMES[arm::JOINT_COUNT] = {"base", "right", "left", "gripper"};

// הגבולות הנוכחיים (מ-main.cpp). לעדכן אחרי מדידת הטווחים עם servo_test (פקודת p).
const arm::Limits LIMITS = {
  {
    {25, 135, 80},   // base
    {55, 125, 90},   // right
    {75, 105, 90},   // left
    {55, 125, 120},  // gripper
  },
  120,  // gripper open
  60,   // gripper closed
};

// באפליקציה הכיוונים סמנטיים (▸ = ימינה, ▴ = למעלה, קדימה = מתרחק).
// אם מפרק זז הפוך מהחץ, מחליפים כאן את הדגל שלו (נקבע בזמן המדידה).
const bool JOG_INVERTED[arm::JOINT_COUNT] = {true, false, false, false};

const int ATTACH_GAP_MS = 150;          // הפעלת הסרוואים אחד-אחד, כדי לא להפיל את המתח
const int TICK_MS = 20;                 // קצב עדכון הסרוואים (הלולאה עצמה רצה מהר יותר, כדי לא לפספס הודעות)
const int STATE_MOVING_MS = 100;        // פרסום מצב עד 10 פעמים בשנייה בזמן תנועה
const int STATE_IDLE_MS = 1000;         // ופעם בשנייה במנוחה
const unsigned long RECONNECT_MS = 2000;

// ---------- מצב ----------

WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);
arm::ArmCore* core;

bool attached[arm::JOINT_COUNT] = {false, false, false, false};
float written[arm::JOINT_COUNT] = {-1, -1, -1, -1};
bool everConnected = false;
bool wasMqttConnected = false;
unsigned long lastReconnectTry = 0;
int64_t lastServoTick = 0;
int64_t lastPingMs = 0;

// "הפעל" ממצב משוחרר: קודם מחברים את הסרוואים אחד-אחד בלי לחסום את הלולאה,
// ורק כשכולם מחוברים ArmCore מתחיל לנסוע לעמידת הבסיס. כך זמן החיבור לא נספר כזמן תנועה.
bool attachPending = false;
int attachNext = 0;
int64_t lastAttachMs = 0;
int64_t lastStatePublish = 0;
String lastStateJson;

int64_t nowMs() { return esp_timer_get_time() / 1000; }

// ---------- סרוואים ----------

void writeServo(int j, float angle) {
  uint32_t pulseUs = SERVO_MIN_US + (uint32_t)((SERVO_MAX_US - SERVO_MIN_US) * angle / 180.0f);
  uint32_t periodUs = 1000000 / SERVO_FREQ_HZ;
  ledcWrite(PINS[j], (uint32_t)((uint64_t)pulseUs * ((1 << SERVO_RESOLUTION_BITS) - 1) / periodUs));
  written[j] = angle;
}

void releaseAll() {
  for (int j = 0; j < arm::JOINT_COUNT; j++) {
    if (attached[j]) {
      ledcDetach(PINS[j]);
      attached[j] = false;
    }
    // מוחזק ב-LOW ולא באוויר, כדי שרעש על החוט לא יגרום לסרוו לרעוד
    pinMode(PINS[j], OUTPUT);
    digitalWrite(PINS[j], LOW);
    written[j] = -1;
  }
}

void attachOne(int j) {
  ledcAttach(PINS[j], SERVO_FREQ_HZ, SERVO_RESOLUTION_BITS);
  attached[j] = true;
  writeServo(j, core->angle(j));  // הזווית האחרונה שנשלחה (ArmCore מחזיק אותה גם במצב משוחרר)
}

void cancelAttach() {
  attachPending = false;
  attachNext = 0;
}

// שלב אחד של החיבור ההדרגתי; מחזיר true כשכל הסרוואים מחוברים
bool stepAttach(int64_t now) {
  if (attachNext < arm::JOINT_COUNT && now - lastAttachMs >= ATTACH_GAP_MS) {
    attachOne(attachNext++);
    lastAttachMs = now;
  }
  return attachNext >= arm::JOINT_COUNT && now - lastAttachMs >= ATTACH_GAP_MS;
}

void applyPose(int64_t now) {
  if (attachPending) {
    if (!stepAttach(now)) return;
    cancelAttach();
    // מתחילים לנסוע רק אם השרת עדיין חי; אחרת חוזרים למצב משוחרר
    if (mqtt.connected() && now - lastPingMs <= arm::PING_TIMEOUT_MS) {
      core->home(now);
    } else {
      releaseAll();
      return;
    }
  }
  if (core->mode() == arm::RELEASED) {
    bool any = false;
    for (int j = 0; j < arm::JOINT_COUNT; j++) any |= attached[j];
    if (any) releaseAll();
    return;
  }
  for (int j = 0; j < arm::JOINT_COUNT; j++) {
    if (!attached[j]) attachOne(j);  // לא אמור לקרות; הגנה בלבד
  }
  for (int j = 0; j < arm::JOINT_COUNT; j++) {
    float a = core->angle(j);
    if (fabsf(a - written[j]) >= 0.2f) writeServo(j, a);
  }
}

// ---------- MQTT ----------

void publishLimits() {
  JsonDocument doc;
  for (int j = 0; j < arm::JOINT_COUNT; j++) {
    JsonObject o = doc[NAMES[j]].to<JsonObject>();
    o["min"] = LIMITS.joint[j].min;
    o["max"] = LIMITS.joint[j].max;
    o["home"] = LIMITS.joint[j].home;
  }
  doc["gripper"]["open"] = LIMITS.gripperOpen;
  doc["gripper"]["closed"] = LIMITS.gripperClosed;
  String out;
  serializeJson(doc, out);
  mqtt.publish(TOPIC_LIMITS, out.c_str(), true);
}

String stateJson() {
  JsonDocument doc;
  arm::Mode m = core->mode();
  doc["mode"] = m == arm::RELEASED ? "released" : (m == arm::READY ? "ready" : "moving");
  for (int j = 0; j < arm::JOINT_COUNT; j++) {
    if (m == arm::RELEASED) doc[NAMES[j]] = nullptr;
    else doc[NAMES[j]] = round((double)core->angle(j) * 10.0) / 10.0;
  }
  if (core->execStatus() != arm::EXEC_NONE) {
    static const char* EXEC_NAMES[] = {"", "accepted", "done", "rejected", "aborted"};
    doc["exec"]["id"] = core->execId();
    doc["exec"]["status"] = EXEC_NAMES[core->execStatus()];
    if (core->execReason()[0]) doc["exec"]["reason"] = core->execReason();
  }
  String out;
  serializeJson(doc, out);
  return out;
}

void publishState(bool force) {
  if (!mqtt.connected()) return;
  int64_t now = nowMs();
  String json = stateJson();
  int64_t elapsed = now - lastStatePublish;
  if (force || (json != lastStateJson && elapsed >= STATE_MOVING_MS) || elapsed >= STATE_IDLE_MS) {
    mqtt.publish(TOPIC_STATE, json.c_str(), true);
    lastStateJson = json;
    lastStatePublish = now;
  }
}

bool parseSpeed(const char* sp, arm::Speed& speed) {
  if (strcmp(sp, "slow") == 0) speed = arm::SLOW;
  else if (strcmp(sp, "normal") == 0) speed = arm::NORMAL;
  else if (strcmp(sp, "fast") == 0) speed = arm::FAST;
  else return false;
  return true;
}

int jointIndex(const char* name) {
  for (int j = 0; j < arm::GRIPPER; j++) {  // רק בסיס/ימני/שמאלי זזים ב-jog
    if (strcmp(name, NAMES[j]) == 0) return j;
  }
  return -1;
}

void onMessage(char* topic, byte* payload, unsigned int length) {
  int64_t now = nowMs();
  lastPingMs = now;  // כל הודעה מהשרת היא סימן חיים
  if (strcmp(topic, TOPIC_PING) == 0) {
    core->ping(now);
    return;
  }
  if (strcmp(topic, TOPIC_CMD) != 0) return;

  JsonDocument doc;
  if (deserializeJson(doc, payload, length)) return;  // JSON פגום: מתעלמים
  const char* type = doc["type"] | "";

  if (strcmp(type, "stop") == 0) {
    cancelAttach();
    core->stop(now);
  } else if (strcmp(type, "home") == 0) {
    if (core->mode() == arm::RELEASED) {
      core->ping(now);
      if (!attachPending) {
        attachPending = true;
        attachNext = 0;
        lastAttachMs = now - ATTACH_GAP_MS;  // הסרוו הראשון מתחבר מיד
      }
    } else {
      core->home(now);
    }
  } else if (strcmp(type, "jogStop") == 0) {
    core->jogStop(now);
  } else if (strcmp(type, "grip") == 0) {
    if (!doc["open"].is<bool>()) return;
    core->grip(doc["open"].as<bool>(), now);
  } else if (strcmp(type, "jog") == 0) {
    int j = jointIndex(doc["joint"] | "");
    int dir = doc["dir"] | 0;
    arm::Speed speed;
    if (!parseSpeed(doc["speed"] | "", speed)) return;
    if (j < 0 || (dir != 1 && dir != -1)) return;
    if (JOG_INVERTED[j]) dir = -dir;
    core->jog(j, dir, speed, now);
  } else if (strcmp(type, "move") == 0) {
    // צעד של משימה: זוויות מוחלטות, ולכן JOG_INVERTED לא חל כאן
    const char* id = doc["id"] | "";
    if (!id[0] || strlen(id) > 47) return;
    arm::Speed speed = arm::SLOW;
    bool valid = parseSpeed(doc["speed"] | "", speed);
    bool has[arm::JOINT_COUNT] = {false, false, false, false};
    float targets[arm::JOINT_COUNT] = {0, 0, 0, 0};
    for (int j = 0; j < arm::JOINT_COUNT; j++) {
      JsonVariant v = doc["targets"][NAMES[j]];
      if (v.isNull()) continue;
      if (!v.is<float>()) valid = false;
      has[j] = true;
      targets[j] = v.as<float>();
    }
    core->move(id, has, targets, speed, valid, now);
  } else {
    return;
  }
  Serial.printf("cmd %s\n", type);
}

void connectMqtt() {
  if (millis() - lastReconnectTry < RECONNECT_MS) return;
  lastReconnectTry = millis();

  String clientId = "sortarm-esp32-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  Serial.printf("MQTT: connecting to %s:%d ...\n", MQTT_HOST, MQTT_PORT);
  // Last Will: אם הזרוע נעלמת בלי להתנתק יפה, השרת יקבל "offline" ויאפיר את הבקרים באפליקציה
  if (!mqtt.connect(clientId.c_str(), TOPIC_STATUS, 0, true, "offline")) {
    Serial.printf("MQTT: failed (state %d)\n", mqtt.state());
    return;
  }
  Serial.println("MQTT: connected");
  // אחרי חיבור מחדש הזרוע לא זזה לבד: חוזרת למצב משוחרר עד "הפעל"
  if (everConnected) core->stop(nowMs());
  everConnected = true;

  mqtt.subscribe(TOPIC_CMD);
  mqtt.subscribe(TOPIC_PING);
  publishLimits();
  mqtt.publish(TOPIC_STATUS, "online", true);
  publishState(true);
}

// ---------- ראשי ----------

void setup() {
  Serial.begin(115200);
  core = new arm::ArmCore(LIMITS, nowMs());
  releaseAll();  // בהדלקה כל המנועים משוחררים — הזרוע לא זזה לבד

  Serial.printf("\n=== SortArm arm_mqtt ===\nWiFi: connecting to %s ...\n", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMessage);
  mqtt.setBufferSize(512);
  mqtt.setKeepAlive(5);  // ניתוק מזוהה תוך שניות, והשרת מפעיל את ה-Last Will
}

void loop() {
  static bool wifiWasUp = false;
  bool wifiUp = WiFi.status() == WL_CONNECTED;
  if (wifiUp && !wifiWasUp) Serial.printf("WiFi: connected, IP %s\n", WiFi.localIP().toString().c_str());
  if (!wifiUp && wifiWasUp) Serial.println("WiFi: lost");
  wifiWasUp = wifiUp;

  bool mqttUp = mqtt.connected();
  if (wasMqttConnected && !mqttUp) {
    // הקשר לשרת נפל: משחררים מיד במקום להחזיק את הסרוואים עד שהחיבור יחזור
    Serial.println("MQTT: lost — releasing servos");
    cancelAttach();
    core->stop(nowMs());
  }
  wasMqttConnected = mqttUp;

  if (wifiUp && !mqttUp) connectMqtt();
  if (mqtt.connected()) mqtt.loop();  // נקרא בכל סיבוב של הלולאה (כמה פעמים בכל tick)

  int64_t now = nowMs();
  if (now - lastServoTick >= TICK_MS) {
    lastServoTick = now;
    core->tick(now);
    applyPose(now);
    publishState(false);
  }
  delay(2);
}
