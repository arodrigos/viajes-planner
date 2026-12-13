#!/usr/bin/env bash
# Doble del binario `claude`: se cuelga y lanza un nieto. Escribe sus pids
# («hijo nieto») en el fichero del primer argumento. Con el segundo argumento
# «ignora», ni el hijo ni el nieto hacen caso de SIGTERM.
if [ "$2" = "ignora" ]; then trap '' TERM; fi
( sleep 300 ) &
echo "$$ $!" > "$1"
wait
