# Simple Proxy Server

A simple HTTP/HTTPS proxy server for testing proxy functionality.

## Setup

The proxy has been set up with Node.js v20 and all dependencies installed.

## Running the Proxy

### Option 1: HTTP Proxy Only (Simpler)

Start the standard HTTP proxy server:

```bash
node proxy.js
```

By default, runs on port **8080**. Use it with:

```bash
export HTTP_PROXY=http://localhost:8080
export HTTPS_PROXY=http://localhost:8080
```

### Option 2: Both HTTP and HTTPS Proxy (Dual Mode)

Start both HTTP and HTTPS proxy servers:

```bash
node proxy-dual.js
```

This starts:
- HTTP proxy on port **8080**
- HTTPS proxy on port **8443**

Use it with:

```bash
# Using HTTP proxy (recommended for testing)
export HTTP_PROXY=http://localhost:8080
export HTTPS_PROXY=http://localhost:8080

# OR using HTTPS proxy (requires certificate trust)
export HTTP_PROXY=https://localhost:8443
export HTTPS_PROXY=https://localhost:8443
export NODE_TLS_REJECT_UNAUTHORIZED=0  # For testing only!
```

### Custom Ports

Change ports with environment variables:

```bash
# HTTP proxy only
PORT=3128 node proxy.js

# Dual mode
HTTP_PORT=3128 HTTPS_PORT=3129 node proxy-dual.js
```

## Using the Proxy with Percy

To test Percy with this proxy, set the environment variables before running Percy:

```bash
export HTTP_PROXY=http://localhost:8080
export HTTPS_PROXY=http://localhost:8080

# Now run your Percy commands
percy snapshot <your-command>
```

Or set them inline:

```bash
HTTP_PROXY=http://localhost:8080 HTTPS_PROXY=http://localhost:8080 percy snapshot <your-command>
```

## Features

- ✅ HTTP proxy support
- ✅ HTTPS proxy support (via CONNECT method)
- ✅ Request logging with timestamps
- ✅ **File logging** - All requests saved to `proxy-requests.log`
- ✅ Error handling
- ✅ CORS headers for cross-origin requests

## Logs

The proxy will log all requests passing through it to both console and the `proxy-requests.log` file:

```
[2025-10-01T10:30:45.123Z] GET http://example.com/path -> http://example.com/path
[2025-10-01T10:30:46.456Z] CONNECT percy.io:443 | Host: percy.io | UA: percy-client... -> HTTPS percy.io:443
```

**Note about HTTPS logging:** For HTTPS requests (using CONNECT method), the proxy can only see the hostname and port, not the full URL path. This is because HTTPS traffic is encrypted end-to-end. The actual HTTP request with the full path happens inside the encrypted tunnel. This is a limitation of how HTTPS proxying works - the proxy establishes a tunnel but cannot inspect the encrypted content.

You can view the log file in real-time:

```bash
# View log file
cat proxy-requests.log

# Watch log file in real-time
tail -f proxy-requests.log
```

## Stopping the Proxy

Press `Ctrl+C` to gracefully shut down the proxy server.

## Testing the Proxy

You can test if the proxy is working with curl:

```bash
# Test HTTP proxy
curl -x http://localhost:8080 http://example.com

# Test HTTPS proxy
curl -x http://localhost:8080 https://example.com
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Port number for the proxy server | 8080 |
| `HTTP_PROXY` | Set this to use the proxy for HTTP requests | - |
| `HTTPS_PROXY` | Set this to use the proxy for HTTPS requests | - |

## Notes

- Both uppercase (`HTTP_PROXY`) and lowercase (`http_proxy`) environment variable formats are supported by most tools
- The proxy logs all requests to help you debug and verify that traffic is going through the proxy
- Make sure no other service is using port 8080 (or your chosen port)
