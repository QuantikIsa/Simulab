CC      := gcc
CFLAGS  := -std=c11 -O3 -Wall -Wextra -Werror
LDFLAGS := -lm

SRC     := src/brusselator.c
BUILD   := build
BIN     := $(BUILD)/brusselator
DATA    := data

WASM_DIR := ../../web/public/wasm/turing
EMCC     := emcc
EMFLAGS  := -O3 -sMODULARIZE=1 -sEXPORT_NAME="createTuringModule" -sEXPORTED_RUNTIME_METHODS='["ccall","cwrap","HEAPF64"]'

SEED    ?= 42

.PHONY: all run wasm clean

all: $(BIN)

$(BIN): $(SRC)
	@mkdir -p $(BUILD)
	$(CC) $(CFLAGS) $(SRC) -o $(BIN) $(LDFLAGS)

run: $(BIN)
	@mkdir -p $(DATA)
	./$(BIN) --seed $(SEED) --out $(DATA)

wasm: $(SRC)
	@mkdir -p $(WASM_DIR)
	$(EMCC) $(SRC) $(EMFLAGS) -o $(WASM_DIR)/brusselator.js

clean:
	rm -rf $(BUILD) $(DATA)