FROM golang:1.27-alpine AS builder
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /out/cloudtape ./cmd/cloudtape

FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata wget
WORKDIR /app
COPY --from=builder /out/cloudtape /app/cloudtape
COPY config/providers.yaml /app/config/providers.yaml
COPY migrations /app/migrations
EXPOSE 8090
ENTRYPOINT ["/app/cloudtape"]
CMD ["serve"]
