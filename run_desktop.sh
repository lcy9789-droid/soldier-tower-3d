#!/usr/bin/env bash
# Launch Soldier Tower 3D as a standalone Windows 11 desktop application!
cd "$(dirname "$0")"
exec ./SoldierTower.exe "$@" < /dev/null
