FROM debian:bookworm-slim

RUN groupadd -g 10001 kuda && useradd -u 10001 -g 10001 -M -s /usr/sbin/nologin kuda

WORKDIR /app

COPY --chmod=0755 kuda-site /app/kuda-site
COPY --chmod=0755 bin/kuda /app/bin/kuda
COPY --chmod=0755 bin/ftlc /app/bin/ftlc
COPY --chmod=0644 dist/boot.js /app/dist/boot.js
COPY --chmod=0644 dist/client.wasm /app/dist/client.wasm
COPY public /app/public
COPY assets /app/assets

RUN chown -R 10001:10001 /app

USER 10001:10001

ENV PATH=/app/bin:/usr/local/bin:/usr/bin:/bin \
    HOME=/tmp \
    TMPDIR=/tmp

EXPOSE 8080

ENTRYPOINT ["/app/kuda-site"]
