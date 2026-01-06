using System;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

class Program
{
    static async Task Main()
    {
        var uri = new Uri(Environment.GetEnvironmentVariable("GATEWAY_WS") ?? "ws://localhost:27100");
        using var ws = new ClientWebSocket();
        Console.WriteLine($"Connecting to {uri}...");
        await ws.ConnectAsync(uri, CancellationToken.None);
        Console.WriteLine("Connected.");

        var receiveTask = Task.Run(async () =>
        {
            var buf = new byte[8192];
            while (ws.State == WebSocketState.Open)
            {
                var res = await ws.ReceiveAsync(new ArraySegment<byte>(buf), CancellationToken.None);
                if (res.MessageType == WebSocketMessageType.Close)
                {
                    Console.WriteLine("Server closed connection");
                    break;
                }
                var msg = Encoding.UTF8.GetString(buf, 0, res.Count);
                Console.WriteLine("RECV: " + msg);
            }
        });

        // 发送示例消息函数
        async Task SendJson(object obj)
        {
            var json = System.Text.Json.JsonSerializer.Serialize(obj);
            var bytes = Encoding.UTF8.GetBytes(json);
            await ws.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None);
            Console.WriteLine("SENT: " + json);
        }

        // 示例：发送 join/create 请求（这里使用一个通用的消息包，需根据你的 Gateway 协议调整）
        var joinMsg = new
        {
            action = "join",
            room = "default",
            options = new { name = "csharp-client" }
        };
        await SendJson(joinMsg);

        // 等待并发送一些游戏消息
        await Task.Delay(500);
        await SendJson(new { action = "message", type = "ready", payload = new { } });
        await Task.Delay(500);
        await SendJson(new { action = "message", type = "move", payload = new { x = 100, y = 200 } });
        await Task.Delay(500);
        await SendJson(new { action = "message", type = "attack", payload = new { targetId = "some-target-id" } });

        await Task.Delay(5000);
        if (ws.State == WebSocketState.Open) await ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "bye", CancellationToken.None);
        await receiveTask;
    }
}
