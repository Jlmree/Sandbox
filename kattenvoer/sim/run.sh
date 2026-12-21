#!/bin/sh
# Bouwt de firmware als gedeelde bibliotheek en draait een half jaar simulatie.
set -e
cd "$(dirname "$0")"
python3 ../tools/maak_pagina.py
g++ -std=c++17 -O2 -fPIC -fno-gnu-unique -shared -Imock -I../kattenvoer sketch.cpp -o sketch.so
g++ -std=c++17 -O2 -rdynamic -Imock wereld.cpp -o wereld -ldl
g++ -std=c++17 -Imock -I../kattenvoer tgtest.cpp -o tgtest && ./tgtest
./wereld ./sketch.so
