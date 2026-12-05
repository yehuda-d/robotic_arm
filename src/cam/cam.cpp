#include <Arduino.h>
#include <WebSocketsClient.h>
#include <WiFi.h>
#include <esp_camera.h>

#include "secrets.h"  // WIFI_SSID, WIFI_PASS, MQTT_HOST (כתובת המחשב שמריץ את השרת)

// קושחת המצלמה (ESP32-CAM AI-Thinker): מתחברת לשרת ב-WebSocket ושולחת תמונות JPEG.
// השרת שולח {"stream":true} כשמישהו צופה ו-{"stream":false} כשכולם עזבו.
// שולחים תמונות רק בזמן סטרים. כל תמונה היא הודעה בינארית אחת עם JPEG שלם.

// ---------- הגדרות ----------

#ifndef SERVER_HTTP_PORT
#define SERVER_HTTP_PORT 3000
#endif

const char* INGEST_PATH = "/camera/ingest";
const unsigned long RECONNECT_MS = 2000;
const unsigned long FRAME_INTERVAL_MS = 66;  // עד ~15 תמונות לשנייה

// הדקי המצלמה בלוח AI-Thinker
#define PWDN_GPIO_NUM 32
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM 0
#define SIOD_GPIO_NUM 26
#define SIOC_GPIO_NUM 27
#define Y9_GPIO_NUM 35
#define Y8_GPIO_NUM 34
#define Y7_GPIO_NUM 39
#define Y6_GPIO_NUM 36
#define Y5_GPIO_NUM 21
#define Y4_GPIO_NUM 19
#define Y3_GPIO_NUM 18
#define Y2_GPIO_NUM 5
#define VSYNC_GPIO_NUM 25
#define HREF_GPIO_NUM 23
#define PCLK_GPIO_NUM 22

const int FLASH_LED_PIN = 4;  // פנס הפלאש: תמיד כבוי

// ---------- מצב ----------

WebSocketsClient webSocket;
bool streaming = false;
bool wsConnected = false;
unsigned long lastFrameMs = 0;

// ---------- מצלמה ----------

void initCamera() {
  camera_config_t config = {};
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;
  config.frame_size = FRAMESIZE_QVGA;  // 320x240
  config.jpeg_quality = 12;
  config.grab_mode = CAMERA_GRAB_LATEST;  // תמיד התמונה הכי עדכנית
  if (psramFound()) {
    config.fb_count = 2;
    config.fb_location = CAMERA_FB_IN_PSRAM;
  } else {
    config.fb_count = 1;
    config.fb_location = CAMERA_FB_IN_DRAM;
  }

  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("CAM: init failed 0x%x\n", err);
    delay(5000);
    ESP.restart();
  }
}

// ---------- WebSocket ----------

void onWebSocketEvent(WStype_t type, uint8_t* payload, size_t length) {
  switch (type) {
    case WStype_CONNECTED:
      wsConnected = true;
      Serial.println("CAM: connected");
      break;
    case WStype_DISCONNECTED:
      wsConnected = false;
      streaming = false;
      Serial.println("CAM: disconnected");
      break;
    case WStype_TEXT: {
      String msg = String((const char*)payload).substring(0, length);
      if (msg.indexOf("\"stream\":true") >= 0) {
        streaming = true;
        Serial.println("CAM: streaming");
      } else if (msg.indexOf("\"stream\":false") >= 0) {
        streaming = false;
        Serial.println("CAM: idle");
      }
      break;
    }
    default:
      break;
  }
}

void sendFrame() {
  camera_fb_t* fb = esp_camera_fb_get();
  if (!fb) return;
  webSocket.sendBIN(fb->buf, fb->len);
  esp_camera_fb_return(fb);
}

// ---------- Arduino ----------

void setup() {
  Serial.begin(115200);
  delay(500);

  pinMode(FLASH_LED_PIN, OUTPUT);
  digitalWrite(FLASH_LED_PIN, LOW);

  initCamera();

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("WiFi: connecting");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.print("\nWiFi: connected, IP ");
  Serial.println(WiFi.localIP());

  webSocket.begin(MQTT_HOST, SERVER_HTTP_PORT, INGEST_PATH);
  webSocket.onEvent(onWebSocketEvent);
  webSocket.setReconnectInterval(RECONNECT_MS);
  // דופק: ping כל 2 שניות, ניתוק אם אין pong תוך 3 שניות פעמיים רצוף
  webSocket.enableHeartbeat(2000, 3000, 2);
}

void loop() {
  webSocket.loop();

  if (streaming && wsConnected && millis() - lastFrameMs >= FRAME_INTERVAL_MS) {
    lastFrameMs = millis();
    sendFrame();
  }
  // כשלא משדרים אין צורך להסתובב ללא הפסקה
  if (!streaming) delay(1);
}
