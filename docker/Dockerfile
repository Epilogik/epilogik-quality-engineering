# EQES 0.4.0 official Linux execution image.
FROM node:22-bookworm@sha256:7c400d78797d8cbe3f6bb21d2227b86af4cd24b0014cc9f62ff989cc16de988e AS node
FROM mcr.microsoft.com/dotnet/sdk:10.0@sha256:cf3f65c82e25016f002204a1940137934f5a368b4fa7084b6b744b08a4832eff AS standard

ENV DEBIAN_FRONTEND=noninteractive \
    DOTNET_NOLOGO=1 \
    DOTNET_CLI_TELEMETRY_OPTOUT=1 \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    EQES_EXECUTION_OS=linux

COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
  && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
  && node -v && npm -v && git --version && dotnet --list-sdks

RUN useradd --create-home --uid 10001 --shell /bin/bash eqes \
  && mkdir -p /workspace /eqes \
  && chown -R eqes:eqes /workspace /eqes /home/eqes

WORKDIR /workspace
USER eqes

LABEL org.epilogik.eqes.version="0.4.0" \
      org.epilogik.eqes.runtime="linux" \
      org.epilogik.eqes.capability="standard" \
      org.epilogik.eqes.image="eqes-linux"
