### Security

- **MCP**: Answer `400` to a request with a malformed URL such as `/%C0`: one request without authentication stopped the HTTP server. Update `h3` from 2.0.1-rc.20 to 2.1.2
