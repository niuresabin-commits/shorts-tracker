#!/bin/sh
# OPTIONAL, only used while the file ~/.daily-tracker/sites.on exists (the owner turned it on).
# Prints the NAME of the website in the front Chrome tab, e.g. youtube.com. The rest of the address is cut off here and never written anywhere.
# Incognito windows are skipped. Nothing is sent anywhere. macOS asks once whether this may talk to Chrome.
/usr/bin/osascript <<'S' 2>/dev/null | /usr/bin/sed -nE 's,^https?://([^/?#]*@)?([^/?#:]+).*,\2,p' | /usr/bin/sed 's/^www\.//' | /usr/bin/tr -cd 'A-Za-z0-9.\n-' | /usr/bin/tr 'A-Z' 'a-z' | /usr/bin/cut -c1-80
if application "Google Chrome" is running then
  with timeout of 40 seconds
    tell application "Google Chrome"
      if (count of windows) is 0 then return ""
      if mode of front window is not "normal" then return ""
      return URL of active tab of front window
    end tell
  end timeout
end if
S
