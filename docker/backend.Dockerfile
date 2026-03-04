# ---- build ----
FROM golang:1.24-alpine AS build
WORKDIR /app

RUN apk add --no-cache git ca-certificates

COPY backend/go.mod backend/go.sum ./backend/
WORKDIR /app/backend
RUN go mod download

COPY backend/ /app/backend/
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o /out/api ./cmd/api

# ---- run ----
FROM alpine:3.20
WORKDIR /srv

RUN apk add --no-cache tzdata
RUN adduser -D -H appuser

COPY --from=build /out/api /srv/api

ENV TZ=Asia/Ho_Chi_Minh

USER appuser
EXPOSE 8080
ENTRYPOINT ["/srv/api"]
