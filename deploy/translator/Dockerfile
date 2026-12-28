# Keep the upstream entrypoint, volume ownership and unprivileged user.
FROM libretranslate/libretranslate@sha256:0fc2e45e252c94adb64046e8f21a6635f860bdeceeff1a15283434a7b7f98c30
COPY recycle.py /tmp/anf-recycle.py
RUN printf '\n' >> scripts/gunicorn_conf.py && cat /tmp/anf-recycle.py >> scripts/gunicorn_conf.py
