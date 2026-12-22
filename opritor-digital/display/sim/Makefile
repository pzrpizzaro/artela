# Simulator PC pentru interfata afisajului (fara SDL): LVGL 9.5 compilat nativ cu un display
# in memorie 800x480 RGB565, UI-ul real (lib/ui) + nucleul real (lib/hmi_core) condus de un
# controler simulat. Genereaza capturile din docs/screenshots si verifica incadrarea textelor.
#
#   make -C display/sim          -> construieste si ruleaza (capturi + verificare)
#   make -C display/sim build    -> doar construieste
# Cerinte: gcc/g++, zlib (libz-dev).
CC       ?= gcc
CXX      ?= g++
ROOT     := ..
LVGL     := $(ROOT)/lib/lvgl
BUILD    := build
INC      := -DLV_CONF_INCLUDE_SIMPLE -I$(ROOT)/include -I$(LVGL) -I$(ROOT)/lib/ui/src -I$(ROOT)/lib/hmi_core/src \
            -isystem $(ROOT)/lib/ArduinoJson/src
CFLAGS   := -O2 -g0 $(INC) -w
CXXFLAGS := -std=c++17 -O1 -g -Wall -Wextra $(INC)

LVGL_SRC := $(shell find $(LVGL)/src -name '*.c')
LVGL_OBJ := $(patsubst $(LVGL)/%.c,$(BUILD)/lvgl/%.o,$(LVGL_SRC))
FONT_SRC := $(wildcard $(ROOT)/lib/ui/src/fonts/*.c)
FONT_OBJ := $(patsubst $(ROOT)/lib/ui/src/fonts/%.c,$(BUILD)/fonts/%.o,$(FONT_SRC))
UI_SRC   := $(wildcard $(ROOT)/lib/ui/src/*.cpp)
UI_OBJ   := $(patsubst $(ROOT)/lib/ui/src/%.cpp,$(BUILD)/ui/%.o,$(UI_SRC))
CORE_SRC := $(wildcard $(ROOT)/lib/hmi_core/src/*.cpp)
CORE_OBJ := $(patsubst $(ROOT)/lib/hmi_core/src/%.cpp,$(BUILD)/core/%.o,$(CORE_SRC))
SIM_OBJ  := $(BUILD)/sim_main.o
OUT      := $(ROOT)/docs/screenshots

.PHONY: all build run clean
all: run
build: $(BUILD)/hmi_sim

$(BUILD)/lvgl/%.o: $(LVGL)/%.c $(ROOT)/include/lv_conf.h
	@mkdir -p $(dir $@)
	@$(CC) $(CFLAGS) -c $< -o $@
$(BUILD)/fonts/%.o: $(ROOT)/lib/ui/src/fonts/%.c
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -c $< -o $@
$(BUILD)/ui/%.o: $(ROOT)/lib/ui/src/%.cpp $(wildcard $(ROOT)/lib/ui/src/*.h) $(wildcard $(ROOT)/lib/hmi_core/src/*.h)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@
$(BUILD)/core/%.o: $(ROOT)/lib/hmi_core/src/%.cpp $(wildcard $(ROOT)/lib/hmi_core/src/*.h)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@
$(BUILD)/sim_main.o: sim_main.cpp $(wildcard $(ROOT)/lib/ui/src/*.h) $(wildcard $(ROOT)/lib/hmi_core/src/*.h)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(BUILD)/hmi_sim: $(LVGL_OBJ) $(FONT_OBJ) $(UI_OBJ) $(CORE_OBJ) $(SIM_OBJ)
	$(CXX) $^ -o $@ -lz -lm

run: $(BUILD)/hmi_sim
	@mkdir -p $(OUT)
	./$(BUILD)/hmi_sim $(OUT)

clean:
	rm -rf $(BUILD)
