#include <Arduino.h>
#include <esp_system.h>

// בדיקת שולחן: מזיזים את הסרוואים אחד בכל פעם מה-Serial Monitor, כדי למצוא איזה מהם
// מרעיש, איפה הגבולות המכניים של כל מפרק, ולאיזה כיוון כל אחד מסתובב.
// כל הסרוואים מתחילים משוחררים: בלי אות הסרוו רפוי ומושך כמעט אפס זרם.

const int SERVO_FREQ_HZ = 50;
const int SERVO_RESOLUTION_BITS = 16;
const int SERVO_MIN_US = 544;
const int SERVO_MAX_US = 2400;
const int STEP_DEG = 5;

struct Joint {
  const char* name;
  int pin;
  int angle;
  bool energized;
};

Joint joints[] = {
  {"base",    19, 90, false},
  {"right",   17, 90, false},
  {"left",    18, 90, false},
  {"gripper", 16, 90, false},
};
const int JOINT_COUNT = sizeof(joints) / sizeof(joints[0]);
int selected = 0;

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

void printStatus() {
  for (int i = 0; i < JOINT_COUNT; i++) {
    Serial.printf("%s %d %-8s G%-2d  %3d deg  %s\n", i == selected ? ">" : " ", i + 1,
                  joints[i].name, joints[i].pin, joints[i].angle,
                  joints[i].energized ? "ON" : "released");
  }
}

void printHelp() {
  Serial.println("Commands (press Enter after each):");
  Serial.println("  1-4    select servo");
  Serial.println("  a90    move selected servo to 90 degrees (any 0-180)");
  Serial.println("  + / -  move selected servo 5 degrees");
  Serial.println("  r      release selected servo (goes limp)");
  Serial.println("  R      release ALL servos");
  Serial.println("  s      show status    ?  show this help");
}

// שורה אחת בולטת עם הזווית, כדי שיהיה קל לקרוא אותה תוך כדי בדיקה
void printAngle(const Joint& joint) {
  Serial.printf("==> %d %s: %d deg %s\n", selected + 1, joint.name, joint.angle,
                joint.energized ? "" : "(released)");
}

void handleCommand(const String& cmd) {
  Joint& joint = joints[selected];

  if (cmd.length() == 1 && cmd[0] >= '1' && cmd[0] < '1' + JOINT_COUNT) {
    selected = cmd[0] - '1';
    printAngle(joints[selected]);
  } else if (cmd == "+" || cmd == "-") {
    joint.angle = constrain(joint.angle + (cmd == "+" ? STEP_DEG : -STEP_DEG), 0, 180);
    energize(joint);
    printAngle(joint);
  } else if (cmd[0] == 'a') {
    joint.angle = constrain(cmd.substring(1).toInt(), 0, 180);
    energize(joint);
    printAngle(joint);
  } else if (cmd == "r") {
    release(joint);
    printAngle(joint);
  } else if (cmd == "R") {
    for (int i = 0; i < JOINT_COUNT; i++) release(joints[i]);
    printStatus();
  } else if (cmd == "s") {
    printStatus();
  } else if (cmd == "?") {
    printHelp();
  } else {
    Serial.printf("Unknown command '%s', type ? for help\n", cmd.c_str());
  }
}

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
