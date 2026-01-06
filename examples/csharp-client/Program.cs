using System;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using RoomKit;

class Program
{
    static async Task Main()
    {
        var uri = new Uri(Environment.GetEnvironmentVariable("GATEWAY_WS") ?? "ws://localhost:27100/ws");
        using var ws = new ClientWebSocket();
        Console.WriteLine($"Connecting to {uri}...");
        await ws.ConnectAsync(uri, CancellationToken.None);
        Console.WriteLine("✓ Connected.");

        var cts = new CancellationTokenSource();
        var authTcs = new TaskCompletionSource<AuthResponse>();

        // 接收循环
        var receiveTask = Task.Run(async () =>
        {
            var buf = new byte[8192];
            while (!cts.IsCancellationRequested && ws.State == WebSocketState.Open)
            {
                try
                {
                    var res = await ws.ReceiveAsync(new ArraySegment<byte>(buf), cts.Token);
                    if (res.MessageType == WebSocketMessageType.Close)
                    {
                        Console.WriteLine("Server closed connection");
                        break;
                    }
                    var msgText = Encoding.UTF8.GetString(buf, 0, res.Count);
                    Console.WriteLine($"← RECV: {msgText}");

                    // 解析消息
                    var msg = JsonSerializer.Deserialize<WsMessage>(msgText);
                    if (msg?.MsgType == MessageType.AUTH)
                    {
                        // 认证响应
                        var payload = JsonSerializer.Deserialize<AuthResponse>(
                            JsonSerializer.Serialize(msg.Payload));
                        if (payload != null)
                        {
                            authTcs.TrySetResult(payload);
                        }
                    }
                    else if (msg?.MsgType == MessageType.STATE_FULL)
                    {
                        Console.WriteLine("  ✓ Received full state update");
                    }
                    else if (msg?.MsgType == MessageType.ROOM_MESSAGE)
                    {
                        Console.WriteLine("  ✓ Received room message");
                    }
                }
                catch (OperationCanceledException) { break; }
                catch (Exception ex)
                {
                    Console.WriteLine($"Receive error: {ex.Message}");
                    break;
                }
            }
        }, cts.Token);

        // 发送 JSON 消息
        async Task SendMessage(string msgType, object payload, string? reqId = null)
        {
            var message = new WsMessage
            {
                MsgType = msgType,
                Payload = payload,
                ReqId = reqId
            };
            var json = JsonSerializer.Serialize(message);
            var bytes = Encoding.UTF8.GetBytes(json);
            try
            {
                await ws.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None);
                Console.WriteLine($"→ SENT: {msgType}");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Send error: {ex.Message}");
            }
        }

        // 1. 认证
        Console.WriteLine("\n[1/3] Authenticating...");
        var authReqId = Guid.NewGuid().ToString();
        var token = "csharp-" + Guid.NewGuid().ToString().Substring(0, 8);
        await SendMessage(MessageType.AUTH, new { token }, authReqId);

        // 等待认证结果
        var authTask = authTcs.Task;
        var finished = await Task.WhenAny(authTask, Task.Delay(3000));
        if (finished != authTask)
        {
            Console.WriteLine("✗ Auth timeout");
            cts.Cancel();
            return;
        }

        var authResult = await authTask;
        if (!authResult.Success)
        {
            Console.WriteLine($"✗ Auth failed: {authResult.Error}");
            cts.Cancel();
            return;
        }
        Console.WriteLine($"✓ Authenticated as: {authResult.UserId}");

        // 2. 加入或创建房间
        Console.WriteLine("\n[2/3] Joining room...");
        var joinReqId = Guid.NewGuid().ToString();
        await SendMessage(
            MessageType.ROOM_JOIN_OR_CREATE,
            new { roomId = "demo-room", gameType = "game" },
            joinReqId
        );

        // 等待一下让房间加入完成
        await Task.Delay(500);
        Console.WriteLine("✓ Room joined (demo-room)");

        // 3. 发送游戏消息
        Console.WriteLine("\n[3/3] Sending game messages...");
        
        // 心跳任务
        var pingTask = Task.Run(async () =>
        {
            try
            {
                while (!cts.IsCancellationRequested && ws.State == WebSocketState.Open)
                {
                    await Task.Delay(TimeSpan.FromSeconds(5), cts.Token);
                    await SendMessage(MessageType.HEARTBEAT, new { 
                        timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() 
                    });
                }
            }
            catch (OperationCanceledException) { }
        }, cts.Token);

        // 游戏动作任务
        var actionTask = Task.Run(async () =>
        {
            var rnd = new Random();
            try
            {
                for (int i = 0; i < 5 && !cts.IsCancellationRequested; i++)
                {
                    await Task.Delay(TimeSpan.FromSeconds(2), cts.Token);
                    
                    // 发送 move 消息
                    var x = rnd.Next(0, 1000);
                    var y = rnd.Next(0, 1000);
                    await SendMessage("move", new { x, y });
                    Console.WriteLine($"  → Sent move: ({x}, {y})");
                    
                    await Task.Delay(1000, cts.Token);
                    
                    // 发送 attack 消息
                    await SendMessage("attack", new { targetId = "enemy-" + rnd.Next(1, 5) });
                    Console.WriteLine($"  → Sent attack");
                }
            }
            catch (OperationCanceledException) { }
        }, cts.Token);

        // 等待动作完成
        await actionTask;
        
        Console.WriteLine("\n✓ Demo completed!");
        await Task.Delay(1000);
        
        // 清理
        cts.Cancel();
        try 
        { 
            if (ws.State == WebSocketState.Open) 
                await ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "Demo completed", CancellationToken.None); 
        } 
        catch { }
        
        await Task.WhenAll(receiveTask, pingTask);
    }
}
