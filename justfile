default:
    @just --list

# Z-Platform manages launchd and the per-project staging directory.
zp_root := env("ZP_ROOT", "../Z-Platform")

dev:
    zp start twincircuit

test:
    python3 -B "{{zp_root}}/recipe.py" test '*.js' assets

lint:
    deno lint *.js

build:
    deno task wasm
    python3 -B "{{zp_root}}/recipe.py" stage

install:
    test -s index.html && test -s server.js
    python3 -B "{{zp_root}}/recipe.py" install

clean:
    python3 -B "{{zp_root}}/recipe.py" clean

# The test recipe runs this target in a disposable checkout.
_zp-test:
    test -n "$ZP_TEST_HOME" && test "$HOME" = "$ZP_TEST_HOME"
    deno test --allow-read=assets --allow-net=127.0.0.1 test.js
