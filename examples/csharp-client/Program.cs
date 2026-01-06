using System;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

class Program
{
    static async Task Main()
    {
        var uri = new Uri(Environment.GetEnvironmentVariable("GATEWAY_WS") ?? "ws://localhost:27100/ws");
        using var ws = new ClientWebSocket();
        Console.WriteLine($"Connecting to {uri}...");
        await ws.ConnectAsync(uri, CancellationToken.None);
        Console.WriteLine("Connected.");

        var cts = new CancellationTokenSource();
        var authTcs = new TaskCompletionSource<bool>();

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
                    var msg = Encoding.UTF8.GetString(buf, 0, res.Count);
                    Console.WriteLine("RECV: " + msg);

                    // 检查鉴权成功
                    if (msg.Contains("\"msgType\":\"gw:auth:ok\"") || msg.Contains("\"msgType\":\"gw:auth_ok\""))
                    {
                        authTcs.TrySetResult(true);
                    }
                }
                catch (OperationCanceledException) { break; }
                catch (Exception ex)
                {
                    Console.WriteLine("Receive error: " + ex.Message);
                    break;
                }
            }
        }, cts.Token);

        // 发送 JSON 的 helper
        async Task SendJson(object obj)
        {
            var json = System.Text.Json.JsonSerializer.Serialize(obj);
            var bytes = Encoding.UTF8.GetBytes(json);
            try
            {
                await ws.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None);
                Console.WriteLine("SENT: " + json);
            }
            catch (Exception ex)
            {
                Console.WriteLine("Send error: " + ex.Message);
            }
        }

        // 发送鉴权（需要一个非空 token）
        var reqId = Guid.NewGuid().ToString();
        var token = "csharp-" + Guid.NewGuid().ToString().Substring(0, 8);
        await SendJson(new { msgType = "gw:auth", payload = new { token }, reqId });

        // 等待鉴权结果（超时 3s）
        var authTask = authTcs.Task;
        var finished = await Task.WhenAny(authTask, Task.Delay(3000));
        if (finished != authTask)
        {
            Console.WriteLine("Auth timeout or failed, continuing anyway");
        }

        // 加入或创建房间（使用 chat 示例的 gameType）
        var joinReqId = Guid.NewGuid().ToString();
        await SendJson(new { msgType = "gw:room:join-or-create", payload = new { roomId = "room-1", gameType = "game" }, reqId = joinReqId });

        // 周期性 ping（应用层）
        var pingTask = Task.Run(async () =>
        {
            try
            {
                while (!cts.IsCancellationRequested && ws.State == WebSocketState.Open)
                {
                    await Task.Delay(TimeSpan.FromSeconds(5), cts.Token);
                    var ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                    await SendJson(new { msgType = "gw:heartbeat", payload = new { timestamp = ts } });
                }
            }
            catch (OperationCanceledException) { /* cancelled */ }
        }, cts.Token);

        // 周期性发送游戏动作（move/attack）
        var actionTask = Task.Run(async () =>
        {
            var rnd = new Random();
            try
            {
                while (!cts.IsCancellationRequested && ws.State == WebSocketState.Open)
                {
                    await Task.Delay(TimeSpan.FromSeconds(2), cts.Token);
                    var x = rnd.Next(0, 1000);
                    var y = rnd.Next(0, 1000);
                    await SendJson(new { msgType = "move", payload = new { x = x, y = y } });
                    await Task.Delay(1000, cts.Token);
                    await SendJson(new { msgType = "attack", payload = new { targetId = "some-target-id" } });
                }
            }
            catch (OperationCanceledException) { /* cancelled */ }
        }, cts.Token);

        // 运行指定时间后停止（容器外运行时可以删掉）
        await Task.Delay(TimeSpan.FromSeconds(12));
        cts.Cancel();

        try { if (ws.State == WebSocketState.Open) await ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "bye", CancellationToken.None); } catch { }
        await Task.WhenAll(new[] { receiveTask, pingTask, actionTask });
    }
}
