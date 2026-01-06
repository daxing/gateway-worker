# C# Client Example for RoomKit

This is a minimal .NET console client that connects to RoomKit Gateway via WebSocket and sends example messages (`ready`, `move`, `attack`). It is intended to simulate a Unity client without requiring Unity.

Run:

```bash
# Requires .NET SDK (dotnet)
dotnet run --project examples/csharp-client

# or set gateway address:
GATEWAY_WS=ws://localhost:27100 dotnet run --project examples/csharp-client
```

Note: The exact message envelope may need adjusting to match your Gateway's expected protocol. The sample sends JSON messages with `action`/`type`/`payload` fields — update accordingly to match RoomKit gateway format used by `examples/simple-chat`.

Docker (no local dotnet required):

```bash
# Build image
docker build -t roomkit-csharp-client:latest examples/csharp-client

# Run container using host network so it can reach ws://localhost:27100
docker run --rm --network host roomkit-csharp-client:latest
```
