# Teste native pentru display/lib/hmi_core (fara PlatformIO):   make -C display/test_native
#
#   make            -> teste unitare + testul de integrare cu nucleul REAL al controlerului
#   make unit       -> doar testele unitare
#   make integration-> doar integrarea (construieste protocol_host din firmware/, in build/fw/)
#
# Integrarea compileaza sursele firmware-ului (firmware/lib/core + test/support +
# test_native/protocol_host.cpp) DOAR pentru citire, intr-un director propriu (build/fw),
# fara a modifica nimic in firmware/.
CXX      ?= g++
ROOT     := ..
CORE     := $(ROOT)/lib/hmi_core/src
JSON     := $(ROOT)/lib/ArduinoJson/src
FW       := $(ROOT)/../firmware
BUILD    := build
CXXFLAGS := -std=c++17 -O1 -g -Wall -Wextra -Werror -Wshadow -I$(CORE) -isystem $(JSON) -isystem .
TESTFLAGS:= -std=c++17 -O1 -g -Wall -Wextra -Werror -I$(CORE) -isystem $(JSON) -isystem .

CORE_SRC := $(wildcard $(CORE)/*.cpp)
CORE_OBJ := $(patsubst $(CORE)/%.cpp,$(BUILD)/core/%.o,$(CORE_SRC))
UNIT_SRC := test_main.cpp test_framer.cpp test_link.cpp test_cutting.cpp test_projects.cpp test_app.cpp
UNIT_OBJ := $(patsubst %.cpp,$(BUILD)/tests/%.o,$(UNIT_SRC))

# --- controlerul real (doar citire din firmware/)
FW_CORE  := $(FW)/lib/core/src
FW_SRC   := $(wildcard $(FW_CORE)/*.cpp)
FW_OBJ   := $(patsubst $(FW_CORE)/%.cpp,$(BUILD)/fw/%.o,$(FW_SRC))
FWFLAGS  := -std=c++17 -O1 -g -w -DOPRITOR_NATIVE=1 -I$(FW_CORE) -I$(FW)/test/support -isystem $(FW)/test_native/vendor
HOST_BIN := $(BUILD)/fw/protocol_host

.PHONY: all test unit integration clean
all: test
test: unit integration

$(BUILD)/core/%.o: $(CORE)/%.cpp $(wildcard $(CORE)/*.h)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(BUILD)/tests/%.o: %.cpp $(wildcard $(CORE)/*.h) test_util.h
	@mkdir -p $(dir $@)
	$(CXX) $(TESTFLAGS) -c $< -o $@

$(BUILD)/run_unit: $(CORE_OBJ) $(UNIT_OBJ)
	$(CXX) $^ -o $@

unit: $(BUILD)/run_unit
	./$(BUILD)/run_unit

$(BUILD)/fw/%.o: $(FW_CORE)/%.cpp $(wildcard $(FW_CORE)/*.h)
	@mkdir -p $(dir $@)
	$(CXX) $(FWFLAGS) -c $< -o $@
$(BUILD)/fw/protocol_host.o: $(FW)/test_native/protocol_host.cpp $(wildcard $(FW_CORE)/*.h) $(wildcard $(FW)/test/support/*.h)
	@mkdir -p $(dir $@)
	$(CXX) $(FWFLAGS) -c $< -o $@
$(HOST_BIN): $(FW_OBJ) $(BUILD)/fw/protocol_host.o
	$(CXX) $^ -o $@

$(BUILD)/run_integration: $(CORE_OBJ) $(BUILD)/tests/test_main.o $(BUILD)/tests/test_integration.o
	$(CXX) $^ -o $@

integration: $(BUILD)/run_integration $(HOST_BIN)
	PROTOCOL_HOST=$(HOST_BIN) ./$(BUILD)/run_integration

clean:
	rm -rf $(BUILD)
