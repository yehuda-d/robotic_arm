#include <Arduino.h>

// הג'ויסטיק מוציא מתח אנלוגי, ולכן הוא חייב להיות על פיני ADC1 (ה-ADC2 מפסיק לעבוד כשה-WiFi פועל)
const int JOY_X_PIN = 34;
const int JOY_Y_PIN = 35;

// סרוו רגיל: אות של 50Hz, פולס של 544-2400 מיקרו-שניות עבור 0-180 מעלות.
// האות נוצר עם ה-PWM המובנה של ה-ESP32, כך שלא צריך ספריית Servo.
const int SERVO_FREQ_HZ = 50;
const int SERVO_RESOLUTION_BITS = 16;
const int SERVO_MIN_US = 544;
const int SERVO_MAX_US = 2400;

// תזוזה של הג'ויסטיק (בסקאלה 0-4095) סביב המרכז שמתעלמים ממנה, כדי שרעש במנוחה לא יזיז את הסרוו
const int DEADZONE = 300;
// מהירות הסרוו כשהג'ויסטיק דחוף עד הסוף, במעלות לשנייה
const float MAX_SPEED_DEG_PER_SEC = 60.0;
const int LOOP_MS = 20;

struct Joint {
  const char* name;
  int pin;
  float angle;
  // לצמצם את הטווח אחרי שמוצאים איפה כל מפרק פוגע במסגרת, כדי שהסרוו אף פעם לא יילחץ נגדה
  float minAngle;
  float maxAngle;
  // הופך את כיוון הג'ויסטיק למפרקים שזזים הפוך מהג'ויסטיק
  bool inverted;
};

// הגבולות של בסיס ושמאלי נמדדו בבדיקת השולחן. ימני ותפסנית עוד לא נמדדו,
// אז יש להם טווח זהיר של 35 מעלות לכל צד עד שנמדוד אותם
Joint joints[] = {
  {"base",    19, 90, 25, 135, true},
  {"right",   17, 90, 55, 125, false},
  {"left",    18, 90, 75, 105, false},
  {"gripper", 16, 90, 55, 125, false},
};
const int JOINT_COUNT = sizeof(joints) / sizeof(joints[0]);

// ג'ויסטיק אחד, שני צירים, ארבעה מפרקים: כל מצב מחבר את הג'ויסטיק לזוג מפרקים אחר.
// שולחים 'm' ב-Serial Monitor כדי להחליף מצב.
struct Mode {
  int xJoint;
  int yJoint;
};
const Mode MODES[] = {
  {0, 1},  // X -> בסיס,    Y -> ימני
  {3, 2},  // X -> תפסנית, Y -> שמאלי
};
const int MODE_COUNT = sizeof(MODES) / sizeof(MODES[0]);
int mode = 0;

int centerX;
int centerY;

void writeServo(const Joint& joint) {
  uint32_t pulseUs = SERVO_MIN_US + (SERVO_MAX_US - SERVO_MIN_US) * joint.angle / 180;
  uint32_t periodUs = 1000000 / SERVO_FREQ_HZ;
  ledcWrite(joint.pin, pulseUs * ((1 << SERVO_RESOLUTION_BITS) - 1) / periodUs);
}

void printMode() {
  Serial.printf("Mode %d: X -> %s, Y -> %s\n", mode,
                joints[MODES[mode].xJoint].name, joints[MODES[mode].yJoint].name);
}

// מזיז את המפרק ביחס למרחק שהג'ויסטיק נדחף מעבר לאזור המת
void driveJoint(Joint& joint, int stickOffset) {
  if (abs(stickOffset) <= DEADZONE) return;
  if (joint.inverted) stickOffset = -stickOffset;

  float push = constrain(stickOffset / 2048.0f, -1.0f, 1.0f);
  int lastPrinted = (int)joint.angle;
  joint.angle = constrain(joint.angle + push * MAX_SPEED_DEG_PER_SEC * LOOP_MS / 1000,
                          joint.minAngle, joint.maxAngle);
  writeServo(joint);

  if ((int)joint.angle != lastPrinted) Serial.printf("%s: %d\n", joint.name, (int)joint.angle);
}

void setup() {
  Serial.begin(115200);
  // הסרוואים קופצים לזווית ההתחלה אחד אחרי השני: ארבעה שמתחילים יחד יכולים למשוך
  // יותר זרם ממה שהספק נותן, להוריד את המתח ולגרום ל-ESP לעשות ריסט
  for (int i = 0; i < JOINT_COUNT; i++) {
    // זווית ההתחלה תמיד בתוך הטווח, גם אם הטווח שנמדד לא כולל 90
    joints[i].angle = constrain(joints[i].angle, joints[i].minAngle, joints[i].maxAngle);
    ledcAttach(joints[i].pin, SERVO_FREQ_HZ, SERVO_RESOLUTION_BITS);
    writeServo(joints[i]);
    delay(500);
  }
  // המיקום של הג'ויסטיק במנוחה בזמן ההדלקה נקבע כמרכז, ולכן לא נוגעים בו בזמן שהלוח עולה
  centerX = analogRead(JOY_X_PIN);
  centerY = analogRead(JOY_Y_PIN);
  Serial.printf("Joystick center: X=%d Y=%d\n", centerX, centerY);
  printMode();
}

void loop() {
  if (Serial.available() && Serial.read() == 'm') {
    mode = (mode + 1) % MODE_COUNT;
    printMode();
  }

  driveJoint(joints[MODES[mode].xJoint], analogRead(JOY_X_PIN) - centerX);
  driveJoint(joints[MODES[mode].yJoint], analogRead(JOY_Y_PIN) - centerY);
  delay(LOOP_MS);
}
