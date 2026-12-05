#pragma once
// מעתיקים את הקובץ הזה ל-include/secrets.h וממלאים. secrets.h לא נכנס לגיט.

#define WIFI_SSID "your-wifi-name"
#define WIFI_PASS "your-wifi-password"
// כתובת ה-IP של המחשב שמריץ את השרת (השרת מדפיס אותה בהפעלה: "MQTT <ip>:1883")
#define MQTT_HOST "10.0.0.4"
#define MQTT_PORT 1883
// פורט שרת ה-HTTP של SortArm (המצלמה שולחת אליו וידאו ב-WebSocket)
#define SERVER_HTTP_PORT 3000
