#include <Arduino.h>
#include <esp_system.h>

// בדיקת שולחן ומדידת טווחים: מזיזים את הסרוואים אחד בכל פעם מה-Serial Monitor,
// שומרים לכל מפרק את הגבול התחתון והעליון, ובסוף מדפיסים דוח עם שורות מוכנות ל-main.cpp.
// כל הסרוואים מתחילים משוחררים: בלי אות הסרוו רפוי ומושך כמעט אפס זרם.

// ---------- הגדרות סרוו (זהות ל-main.cpp) ----------
const int SERVO_FREQ_HZ = 50;
const int SERVO_RESOLUTION_BITS = 16;
const int SERVO_MIN_US = 544;
const int SERVO_MAX_US = 2400;

// ---------- הגדרות בדיקה ----------
const int COARSE_STEP_DEG = 5;
const int FINE_STEP_DEG = 1;
// תנועה איטית למעלה אחת בכל פעם, כדי שפקודה כמו a20 לא תטיח את המפרק במסגרת
const int SWEEP_MS_PER_DEG = 15;
// מרווח ביטחון שמורידים מכל גבול מכני כשמציעים ערכים ל-main.cpp
const int SAFETY_MARGIN_DEG = 3;
const int NOT_SET = -1;

enum Status { UNTESTED, WORKING, DEAD };

struct Joint {
  const char* name;
  int pin;
  bool inverted;  // מועתק מ-main.cpp, רק כדי שהדוח ידפיס שורה מלאה
  int angle;
  bool energized;
  Status status;
  int minLimit;
  int maxLimit;
};

Joint joints[] = {
  {"base",    19, true,  90, false, UNTESTED, NOT_SET, NOT_SET},
  {"right",   17, false, 90, false, UNTESTED, NOT_SET, NOT_SET},
  {"left",    18, false, 90, false, UNTESTED, NOT_SET, NOT_SET},
  {"gripper", 16, false, 90, false, UNTESTED, NOT_SET, NOT_SET},
};
const int JOINT_COUNT = sizeof(joints) / sizeof(joints[0]);
int selected = 0;

// ---------- חומרה ----------

void writeServo(const Joint& joint) {
  uint32_t pulseUs = SERVO_MIN_US + (SERVO_MAX_US - SERVO_MIN_US) * joint.angle / 180;
  uint32_t periodUs = 1000000 / SERVO_FREQ_HZ;
  ledcWrite(joint.pin, pulseUs * ((1 << SERVO_RESOLUTION_BITS) - 1) / periodUs);
}

void energize(Joint& joint) {
  if (!joint.energized) {
    ledcAttach(joint.pin, SERVO_FREQ_HZ, SERVO_RESOLUTION_BITS);
    joint.energized = true;
  }
  writeServo(joint);
}

void release(Joint& joint) {
  if (joint.energized) {
    ledcDetach(joint.pin);
    joint.energized = false;
  }
  // מוחזק ב-LOW ולא באוויר, כדי שרעש על החוט לא יגרום לסרוו לרעוד
  pinMode(joint.pin, OUTPUT);
  digitalWrite(joint.pin, LOW);
}

// מזיז את המפרק לזווית היעד מעלה אחרי מעלה.
// שימו לב: בהפעלה הראשונה הסרוו קופץ לזווית השמורה (90), כי אין לנו דרך לדעת איפה הוא עומד.
void moveTo(Joint& joint, int target) {
  target = constrain(target, 0, 180);
  if (!joint.energized) energize(joint);
  while (joint.angle != target) {
    joint.angle += (target > joint.angle) ? 1 : -1;
    writeServo(joint);
    delay(SWEEP_MS_PER_DEG);
  }
}

// ---------- הדפסות ----------

const char* resetReasonText() {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON:  return "power on";
    case ESP_RST_EXT:      return "reset button";
    case ESP_RST_SW:       return "software restart";
    case ESP_RST_PANIC:    return "crash";
    case ESP_RST_BROWNOUT: return "BROWNOUT - the supply voltage dropped too low";
    default:               return "other";
  }
}

const char* statusText(Status status) {
  switch (status) {
    case WORKING: return "OK";
    case DEAD:    return "DEAD";
    default:      return "untested";
  }
}

void printLimit(int value) {
  if (value == NOT_SET) Serial.print("  --");
  else Serial.printf("%4d", value);
}

void printStatus() {
  Serial.println("  #  joint    pin  angle  power     status    min  max");
  for (int i = 0; i < JOINT_COUNT; i++) {
    const Joint& j = joints[i];
    Serial.printf("%s %d  %-8s G%-2d  %4d   %-8s  %-8s", i == selected ? ">" : " ", i + 1,
                  j.name, j.pin, j.angle, j.energized ? "ON" : "released", statusText(j.status));
    printLimit(j.minLimit);
    printLimit(j.maxLimit);
    Serial.println();
  }
}

void printHelp() {
  Serial.println("Commands (English keyboard, press Enter after each):");
  Serial.println("  1-4     select servo: 1 base, 2 right, 3 left, 4 gripper");
  Serial.println("  a90     move selected servo slowly to 90 degrees (any 0-180)");
  Serial.println("  + / -   move 5 degrees      > / <   move 1 degree");
  Serial.println("  n       save current angle as MIN limit of selected servo");
  Serial.println("  x       save current angle as MAX limit of selected servo");
  Serial.println("  ok      mark selected servo as working");
  Serial.println("  dead    mark selected servo as dead (releases it, blocks moves)");
  Serial.println("  r       release selected servo (goes limp)");
  Serial.println("  R       release ALL servos  <-- use on any loud noise");
  Serial.println("  s       status   p  ranges report   ?  this help");
}

// שורה אחת בולטת עם הזווית, כדי שיהיה קל לקרוא אותה תוך כדי בדיקה
void printAngle(const Joint& joint) {
  Serial.printf("==> %d %s: %d deg %s\n", selected + 1, joint.name, joint.angle,
                joint.energized ? "" : "(released)");
}

// דוח הטווחים: טבלה למסמך + שורות מוכנות להדבקה ב-main.cpp
void printReport() {
  Serial.println("\n=========== RANGES REPORT ===========");
  Serial.println("#  joint    pin  status    min  max  span");
  for (int i = 0; i < JOINT_COUNT; i++) {
    const Joint& j = joints[i];
    Serial.printf("%d  %-8s G%-2d  %-8s", i + 1, j.name, j.pin, statusText(j.status));
    printLimit(j.minLimit);
    printLimit(j.maxLimit);
    if (j.minLimit != NOT_SET && j.maxLimit != NOT_SET) Serial.printf("%5d", j.maxLimit - j.minLimit);
    Serial.println();
  }

  Serial.printf("\n--- for main.cpp (%d deg safety margin) ---\n", SAFETY_MARGIN_DEG);
  for (int i = 0; i < JOINT_COUNT; i++) {
    const Joint& j = joints[i];
    if (j.status == DEAD) {
      Serial.printf("  // %s (G%d) is DEAD - not driven\n", j.name, j.pin);
    } else if (j.minLimit == NOT_SET || j.maxLimit == NOT_SET) {
      Serial.printf("  // %s (G%d) not measured yet\n", j.name, j.pin);
    } else {
      int safeMin = j.minLimit + SAFETY_MARGIN_DEG;
      int safeMax = j.maxLimit - SAFETY_MARGIN_DEG;
      Serial.printf("  {\"%s\", %d, %d, %d, %d, %s},\n", j.name, j.pin, (safeMin + safeMax) / 2,
                    safeMin, safeMax, j.inverted ? "true" : "false");
    }
  }
  Serial.println("=====================================\n");
}

// ---------- פקודות ----------

bool isNumber(const String& text) {
  if (text.length() == 0) return false;
  for (unsigned int i = 0; i < text.length(); i++) {
    if (!isDigit(text[i])) return false;
  }
  return true;
}

// מגבלות כמו n ו-x מסדרות את עצמן: אם שומרים קודם את הגדול, הם מתחלפים
void saveLimit(Joint& joint, bool isMin) {
  if (isMin) joint.minLimit = joint.angle;
  else joint.maxLimit = joint.angle;
  if (joint.minLimit != NOT_SET && joint.maxLimit != NOT_SET && joint.minLimit > joint.maxLimit) {
    int t = joint.minLimit;
    joint.minLimit = joint.maxLimit;
    joint.maxLimit = t;
  }
  if (joint.status == UNTESTED) joint.status = WORKING;
  Serial.printf("==> %s limits: min ", joint.name);
  printLimit(joint.minLimit);
  Serial.print("  max ");
  printLimit(joint.maxLimit);
  Serial.println();
}

void handleCommand(const String& cmd) {
  Joint& joint = joints[selected];
  bool isMove = cmd == "+" || cmd == "-" || cmd == ">" || cmd == "<" || cmd[0] == 'a';

  if (isMove && joint.status == DEAD) {
    Serial.printf("%s is marked DEAD. Type 'ok' first if you really want to move it.\n", joint.name);
    return;
  }

  if (cmd.length() == 1 && cmd[0] >= '1' && cmd[0] < '1' + JOINT_COUNT) {
    selected = cmd[0] - '1';
    printAngle(joints[selected]);
  } else if (cmd == "+" || cmd == "-") {
    moveTo(joint, joint.angle + (cmd == "+" ? COARSE_STEP_DEG : -COARSE_STEP_DEG));
    printAngle(joint);
  } else if (cmd == ">" || cmd == "<") {
    moveTo(joint, joint.angle + (cmd == ">" ? FINE_STEP_DEG : -FINE_STEP_DEG));
    printAngle(joint);
  } else if (cmd[0] == 'a') {
    // בלי בדיקה, "a" לבד היה הופך ל-0 מעלות ומטיח את המפרק
    String number = cmd.substring(1);
    if (!isNumber(number)) {
      Serial.println("Usage: a<angle>, for example a90");
      return;
    }
    moveTo(joint, number.toInt());
    printAngle(joint);
  } else if (cmd == "n" || cmd == "x") {
    saveLimit(joint, cmd == "n");
  } else if (cmd == "ok") {
    joint.status = WORKING;
    printAngle(joint);
  } else if (cmd == "dead") {
    release(joint);
    joint.status = DEAD;
    Serial.printf("==> %s marked DEAD and released\n", joint.name);
  } else if (cmd == "r") {
    release(joint);
    printAngle(joint);
  } else if (cmd == "R") {
    for (int i = 0; i < JOINT_COUNT; i++) release(joints[i]);
    printStatus();
  } else if (cmd == "s") {
    printStatus();
  } else if (cmd == "p") {
    printReport();
  } else if (cmd == "?") {
    printHelp();
  } else {
    Serial.printf("Unknown command '%s', type ? for help\n", cmd.c_str());
  }
}

// ---------- ראשי ----------

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < JOINT_COUNT; i++) release(joints[i]);

  Serial.printf("\n=== Servo bench test ===\nLast reset: %s\n", resetReasonText());
  printHelp();
  printStatus();
}

String line;

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r' || c == '\n') {
      line.trim();
      if (line.length() > 0) handleCommand(line);
      line = "";
    } else {
      line += c;
    }
  }
}
