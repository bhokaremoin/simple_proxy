# Simple Proxy Server

A simple HTTP/HTTPS proxy server for testing proxy functionality.

## Setup

The proxy has been set up with Node.js v20 and all dependencies installed.

## Running the Proxy

Start the proxy server:

```bash
node proxy.js
```

By default, the proxy runs on port **8080**. You can change this by setting the `PORT` environment variable:

```bash
PORT=3128 node proxy.js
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
[2025-10-01T10:30:45.123Z] GET http://example.com/ -> http://example.com/
[2025-10-01T10:30:46.456Z] CONNECT HTTPS example.com:443
```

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
