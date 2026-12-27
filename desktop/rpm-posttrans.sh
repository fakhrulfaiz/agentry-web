#!/bin/sh
# Last step of an rpm install or update. In an update the old version's removal script runs after the new version's
# install script, and takes the `agentry` command away again: put it back.
if [ -x /opt/Agentry/agentry ] && [ ! -e /usr/bin/agentry ]; then
  if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --install /usr/bin/agentry agentry /opt/Agentry/agentry 100 || ln -sf /opt/Agentry/agentry /usr/bin/agentry
  else
    ln -sf /opt/Agentry/agentry /usr/bin/agentry
  fi
fi
# Up to 0.8.17 the API was in this folder; rpm leaves its empty folders behind.
[ -d /opt/Agentry/resources/plugin ] && find /opt/Agentry/resources/plugin -depth -type d -empty -delete
exit 0
