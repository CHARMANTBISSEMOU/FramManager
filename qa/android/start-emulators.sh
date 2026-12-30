#!/usr/bin/env bash
set -euo pipefail
image='system-images;android-30;default;x86_64'
export ANDROID_USER_HOME="${RUNNER_TEMP:?}/framqa-android-home"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo "ANDROID_USER_HOME=$ANDROID_USER_HOME"
echo "ANDROID_AVD_HOME=$ANDROID_AVD_HOME" 
avdmanager="$(find "$ANDROID_HOME/cmdline-tools" -path '*/bin/avdmanager' | head -1)"
emu="$ANDROID_HOME/emulator/emulator"
adb="$ANDROID_HOME/platform-tools/adb"
test -x "$avdmanager"
test -x "$emu"
test -x "$adb"
"$emu" -version
"$emu" -accel-check
df -h . "$HOME"
free -m
"$adb" start-server
trap 'for file in /tmp/fram-*-emu.log; do if [ -f "$file" ]; then echo "=== $file ==="; tail -100 "$file"; fi; done; timeout 10 "$adb" devices -l || true' ERR
boot(){
  local name="$1" port="$2" role="$3" serial="emulator-$2" log="/tmp/fram-$3-emu.log" pid
  printf 'no\n' | "$avdmanager" create avd --force --name "$name" --package "$image" --device pixel_2 --path "$ANDROID_AVD_HOME/$name.avd"
  test -s "$ANDROID_AVD_HOME/$name.avd/config.ini"
  if [ ! -s "$ANDROID_AVD_HOME/$name.ini" ]; then
    printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-30\n' "$ANDROID_AVD_HOME/$name.avd" > "$ANDROID_AVD_HOME/$name.ini"
  fi
  "$emu" -list-avds | tee /tmp/fram-avd-list.log
  grep -Fx "$name" /tmp/fram-avd-list.log
  "$emu" -avd "$name" -port "$port" -no-window -no-audio -no-snapshot -no-boot-anim -gpu swiftshader_indirect -memory 1536 -cores 2 -partition-size 1536 -camera-front none -camera-back none > "$log" 2>&1 &
  pid=$!
  echo "Booting $serial (PID $pid)"
  for n in $(seq 1 100); do
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "$serial process exited"; tail -100 "$log"; return 1
    fi
    if timeout 5 "$adb" -s "$serial" shell getprop sys.boot_completed 2>/dev/null | grep -qx '1' && timeout 5 "$adb" -s "$serial" shell service check package 2>/dev/null | grep -q 'found'; then
      timeout 10 "$adb" -s "$serial" shell input keyevent 82
      for key in window_animation_scale transition_animation_scale animator_duration_scale; do
        timeout 10 "$adb" -s "$serial" shell settings put global "$key" 0 || true
      done
      echo "BOOT OK $serial"
      return 0
    fi
    if [ "$((n % 10))" -eq 0 ]; then timeout 5 "$adb" devices -l || true; tail -15 "$log"; fi
    sleep 3
  done
  echo "Boot timeout $serial"; tail -100 "$log"; return 1
}
boot framqa-owner 5554 owner
boot framqa-member 5556 member
timeout 10 "$adb" devices -l
