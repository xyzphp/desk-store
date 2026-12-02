FROM docker.io/library/golang:1.27.4-alpine3.24@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280 AS build

WORKDIR /src
COPY deploy/static-server.go ./static-server.go
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /static-server ./static-server.go

FROM scratch

ARG SOURCE_URL=https://github.com/xyzphp/desk-store
ARG SOURCE_REVISION
LABEL org.opencontainers.image.source="${SOURCE_URL}" \
      org.opencontainers.image.revision="${SOURCE_REVISION}"

COPY --from=build /static-server /static-server
COPY dist/site/ /srv/site/

USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/static-server"]
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s \
    CMD ["/static-server", "-healthcheck"]
