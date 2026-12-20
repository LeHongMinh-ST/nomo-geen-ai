# Official Alpine Postgres with pgvector compiled in for the knowledge-base
# migration. Keep the Alpine base so text collations stay compatible with the
# data volume; `pg_trgm` ships with the official image.
FROM postgres:16-alpine

ARG PGVECTOR_VERSION=v0.8.7

RUN apk add --no-cache --virtual .build-deps build-base git \
  && git clone --depth 1 --branch "${PGVECTOR_VERSION}" https://github.com/pgvector/pgvector.git /tmp/pgvector \
  && make -C /tmp/pgvector OPTFLAGS="" with_llvm=no \
  && make -C /tmp/pgvector OPTFLAGS="" with_llvm=no install \
  && rm -rf /tmp/pgvector \
  && apk del .build-deps
