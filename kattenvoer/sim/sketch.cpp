// De echte firmware, ongewijzigd ingeladen, met een paar ingangen voor de simulatie.
#include "../kattenvoer/kattenvoer.ino"

extern "C" {
void sim_setup() { setup(); }
void sim_loop() { loop(); }
const char* sim_act(const char* d, const char* key, const char* val) {
  server.args.clear();
  server.args["do"] = d;
  if (key) server.args[key] = val;
  handleAct();
  static std::string r; r = server.lastBody.s; return r.c_str();
}
float sim_food() { return foodG(); }
float sim_total() { return totalG; }
int   sim_state() { return (int)state; }
float sim_avg() { return cfg.avgDaily; }
int   sim_avgdays() { return cfg.avgDays; }
float sim_daysleft() { return daysLeft(); }
int   sim_queue() { return queueN; }
const char* sim_get(const char* what) {
  std::string w = what;
  if (w == "api") handleApi(); else if (w == "history") handleHistory(); else handleEvents();
  static std::string r; r = server.lastBody.s; return r.c_str();
}
}
