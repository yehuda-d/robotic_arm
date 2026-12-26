#pragma once
#include <math.h>
#include <stdint.h>
#include <string.h>

// ליבת הבטיחות של הזרוע: העתק 1:1 של server/src/arm/armCore.ts (שגם הזרוע המדומה משתמשת בו).
// טהורה: לא נוגעת בחומרה ומקבלת את הזמן מבחוץ, כדי שההתנהגות תהיה זהה לסימולטור.

namespace arm {

enum Joint { BASE = 0, RIGHT = 1, LEFT = 2, GRIPPER = 3, JOINT_COUNT = 4 };
enum Mode { RELEASED, READY, MOVING };
enum Speed { SLOW, NORMAL, FAST };
// הקבלה על פקודת move: ACCEPTED = התקבלה והתחילה, DONE = התנועה הסתיימה
enum ExecStatus { EXEC_NONE, ACCEPTED, DONE, REJECTED, ABORTED };

// זהה ל-shared/protocol.ts
const float SPEED_DEG_PER_SEC[] = {20, 45, 70};
const int64_t JOG_DEADMAN_MS = 300;
const int64_t PING_TIMEOUT_MS = 600;
const float ATTACH_SPEED = 20;   // "הפעל" ממצב משוחרר נוסע לאט
const float MOVE_SPEED = 45;     // רגיל

struct JointLimit {
  float min;
  float max;
  float home;
};

struct Limits {
  JointLimit joint[JOINT_COUNT];
  float gripperOpen;
  float gripperClosed;
};

class ArmCore {
 public:
  ArmCore(const Limits& limits, int64_t now) : limits_(limits), lastMessage_(now), lastTick_(now) {
    for (int j = 0; j < JOINT_COUNT; j++) pose_[j] = limits.joint[j].home;
  }

  Mode mode() const { return mode_; }
  float angle(int j) const { return pose_[j]; }
  const Limits& limits() const { return limits_; }
  const char* execId() const { return execId_; }
  ExecStatus execStatus() const { return execStatus_; }
  const char* execReason() const { return execReason_; }

  void tick(int64_t now) { advance(now); }

  void ping(int64_t now) { touch(now); }

  void stop(int64_t now) {
    touch(now);
    abortExec("stopped");
    motion_ = NONE;
    mode_ = RELEASED;
  }

  void home(int64_t now) {
    touch(now);
    if (moveActive()) return;
    float speed = mode_ == RELEASED ? ATTACH_SPEED : MOVE_SPEED;
    for (int j = 0; j < JOINT_COUNT; j++) {
      hasTarget_[j] = true;
      target_[j] = limits_.joint[j].home;
    }
    startTarget(speed);
  }

  void jog(int joint, int dir, Speed speed, int64_t now) {
    touch(now);
    if (moveActive() || mode_ == RELEASED) return;
    if (joint < 0 || joint >= GRIPPER || (dir != 1 && dir != -1)) return;  // רק בסיס/ימני/שמאלי
    float s = SPEED_DEG_PER_SEC[speed];
    if (motion_ == JOG && jogJoint_ == joint && jogDir_ == dir) {
      speed_ = s;
      lastJog_ = now;
    } else {
      motion_ = JOG;
      jogJoint_ = joint;
      jogDir_ = dir;
      speed_ = s;
      lastJog_ = now;
    }
    mode_ = MOVING;
  }

  void jogStop(int64_t now) {
    touch(now);
    abortExec("stopped");
    if (mode_ != RELEASED) halt();
  }

  // תנועה מזוהה לזוויות מוחלטות. has[j] אומר אם המפרק משתתף. valid=false: ההודעה הייתה פגומה.
  void move(const char* id, const bool* has, const float* targets, Speed speed, bool valid, int64_t now) {
    touch(now);
    if (strcmp(id, execId_) == 0) return;  // פקודה כפולה: כבר טופלה, והתוצאה שלה עדיין במצב
    if (moveActive()) return;              // לא דורסים קבלה של תנועה שעוד רצה
    strncpy(execId_, id, sizeof(execId_) - 1);
    execId_[sizeof(execId_) - 1] = 0;
    if (mode_ == RELEASED) return reject("released");
    if (mode_ == MOVING) return reject("busy");
    if (!valid) return reject("invalid");
    bool any = false;
    for (int j = 0; j < JOINT_COUNT; j++) {
      if (!has[j]) continue;
      any = true;
      if (!(targets[j] >= limits_.joint[j].min && targets[j] <= limits_.joint[j].max)) return reject("limits");
    }
    if (!any) return reject("invalid");
    for (int j = 0; j < JOINT_COUNT; j++) {
      hasTarget_[j] = has[j];
      target_[j] = targets[j];
    }
    execStatus_ = ACCEPTED;
    execReason_ = "";
    startTarget(SPEED_DEG_PER_SEC[speed], true);
  }

  void grip(bool open, int64_t now) {
    touch(now);
    if (moveActive() || mode_ == RELEASED) return;
    for (int j = 0; j < JOINT_COUNT; j++) hasTarget_[j] = false;
    hasTarget_[GRIPPER] = true;
    target_[GRIPPER] = open ? limits_.gripperOpen : limits_.gripperClosed;
    startTarget(MOVE_SPEED);
  }

 private:
  enum MotionKind { NONE, JOG, TARGET };

  // כמו handle() ב-TS: קודם מקדמים את הזמן, ורק אז ההודעה נחשבת "חיה"
  void touch(int64_t now) {
    advance(now);
    lastMessage_ = now;
  }

  // בזמן תנועה מזוהה מצייתים רק ל-stop ול-jogStop
  bool moveActive() const { return motion_ == TARGET && identified_; }

  void abortExec(const char* reason) {
    if (!moveActive()) return;
    execStatus_ = ABORTED;
    execReason_ = reason;
  }

  void reject(const char* reason) {
    execStatus_ = REJECTED;
    execReason_ = reason;
  }

  void halt() {
    motion_ = NONE;
    mode_ = READY;
  }

  void startTarget(float speed, bool identified = false) {
    motion_ = TARGET;
    identified_ = identified;
    speed_ = speed;
    mode_ = MOVING;
    step(0);
  }

  void advance(int64_t now) {
    int64_t last = lastTick_;
    if (now <= last) return;
    lastTick_ = now;
    if (mode_ != MOVING || motion_ == NONE) return;

    int64_t deadline = lastMessage_ + PING_TIMEOUT_MS;
    if (motion_ == JOG && lastJog_ + JOG_DEADMAN_MS < deadline) deadline = lastJog_ + JOG_DEADMAN_MS;
    int64_t end = now < deadline ? now : deadline;
    int64_t dt = end - last;
    step(dt > 0 ? (float)dt : 0);
    if (mode_ == MOVING && now > deadline) {
      abortExec("link_timeout");
      halt();
    }
  }

  void step(float dtMs) {
    if (motion_ == NONE) return;
    float delta = speed_ * dtMs / 1000.0f;
    if (motion_ == JOG) {
      const JointLimit& lim = limits_.joint[jogJoint_];
      float next = pose_[jogJoint_] + jogDir_ * delta;
      pose_[jogJoint_] = next < lim.min ? lim.min : (next > lim.max ? lim.max : next);
      return;
    }
    bool arrived = true;
    for (int j = 0; j < JOINT_COUNT; j++) {
      if (!hasTarget_[j]) continue;
      float diff = target_[j] - pose_[j];
      if (fabsf(diff) <= delta) {
        pose_[j] = target_[j];
      } else {
        pose_[j] += (diff > 0 ? 1 : -1) * delta;
        arrived = false;
      }
    }
    if (arrived) {
      if (identified_) execStatus_ = DONE;
      halt();
    }
  }

  Limits limits_;
  Mode mode_ = RELEASED;
  float pose_[JOINT_COUNT];
  MotionKind motion_ = NONE;
  int jogJoint_ = 0;
  int jogDir_ = 1;
  float speed_ = 0;
  int64_t lastJog_ = 0;
  bool hasTarget_[JOINT_COUNT] = {false, false, false, false};
  float target_[JOINT_COUNT] = {0, 0, 0, 0};
  bool identified_ = false;
  char execId_[48] = "";
  ExecStatus execStatus_ = EXEC_NONE;
  const char* execReason_ = "";
  int64_t lastMessage_;
  int64_t lastTick_;
};

}  // namespace arm
