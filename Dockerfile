# ── ビルドステージ ──────────────────────────────────────
FROM node:22-slim AS builder
WORKDIR /app

COPY package*.json tsconfig.json ./
RUN npm ci

COPY src/ ./src/
RUN npx tsc

# ── 実行ステージ ────────────────────────────────────────
FROM node:22-slim
WORKDIR /app

# ffmpeg + yt-dlp + Deno（YouTube JS チャレンジ解決に必要）
# + bgutil-ytdlp-pot-provider（YouTube の PO Token 要求への対応。413/403 の主因になりやすいため導入）
# yt-dlp は --pre（nightly）を追う。YouTube 側の仕様変更への追従が安定版のリリース間隔より
# 速く、403 の直接原因になった client 周りの修正も nightly に先に入るため
# (https://github.com/yt-dlp/yt-dlp/pull/17462)
#
# bgutil は pip のプラグインと /opt のトークン生成スクリプトのメジャーバージョンが違うと
# ダウンロードがエラーになるため、必ず同じ BGUTIL_VERSION を使う
ARG BGUTIL_VERSION=2.0.2
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python3-pip \
    curl \
    ca-certificates \
    unzip \
    && pip3 install --break-system-packages --upgrade --pre 'yt-dlp[default]' "bgutil-ytdlp-pot-provider==${BGUTIL_VERSION}" \
    && curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh \
    && curl -fsSL https://github.com/Brainicism/bgutil-ytdlp-pot-provider/archive/refs/tags/${BGUTIL_VERSION}.tar.gz \
        | tar xz -C /opt \
    && mv "/opt/bgutil-ytdlp-pot-provider-${BGUTIL_VERSION}" /opt/bgutil-ytdlp-pot-provider \
    && (cd /opt/bgutil-ytdlp-pot-provider/server && npm ci && npx tsc) \
    && apt-get purge -y curl unzip \
    && apt-get autoremove -y \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

# API サーバー起動時に yt-dlp を最新の nightly へ更新する（src/ytDlpUpdater.ts）。
# そのため python3-pip はイメージに残している。無効にする場合は 0 を指定する
ENV YT_DL_AUTO_UPDATE=1

VOLUME ["/downloads"]
EXPOSE 8765
ENTRYPOINT ["node", "dist/index.js"]
