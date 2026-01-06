using RoomKit;
using UnityEngine;
using System.Collections.Generic;

/// <summary>
/// 井字棋游戏示例
/// 演示回合制游戏逻辑
/// </summary>
public class TicTacToeExample : MonoBehaviour
{
    [Header("Connection Settings")]
    [SerializeField] private string serverUrl = "ws://localhost:27100/ws";
    [SerializeField] private string authToken = "test-token";
    
    private RoomKitClient client;
    private Room<TicTacToeState> room;
    private bool isMyTurn = false;
    
    async void Start()
    {
        try
        {
            // 创建并认证
            client = new RoomKitClient(serverUrl);
            await client.AuthAsync(authToken);
            Debug.Log($"✓ Authenticated as: {client.UserId}");
            
            // 加入或创建游戏房间
            room = await client.JoinOrCreateAsync<TicTacToeState>("tictactoe", new RoomOptions
            {
                MaxPlayers = 2
            });
            Debug.Log($"✓ Joined room: {room.Id}");
            
            SetupGameListeners();
        }
        catch (System.Exception ex)
        {
            Debug.LogError($"✗ Connection failed: {ex.Message}");
        }
    }
    
    void Update()
    {
        client?.DispatchMessageQueue();
        
        // 测试：按数字键1-9下棋
        if (isMyTurn)
        {
            for (int i = 1; i <= 9; i++)
            {
                if (Input.GetKeyDown(KeyCode.Alpha0 + i))
                {
                    MakeMove(i - 1);
                    break;
                }
            }
        }
    }
    
    void OnDestroy()
    {
        room?.LeaveAsync();
        client?.Disconnect();
    }
    
    // ============ 游戏逻辑 ============
    
    private void SetupGameListeners()
    {
        // 状态更新
        room.OnStateChange += (state) =>
        {
            Debug.Log("\n========== Game State ==========");
            Debug.Log($"Status: {state.Status}");
            Debug.Log($"Current Turn: {state.CurrentTurn}");
            Debug.Log($"Board:");
            PrintBoard(state.Board);
            
            // 判断是否轮到自己
            isMyTurn = state.CurrentTurn == client.UserId && state.Status == "playing";
            
            if (isMyTurn)
            {
                Debug.Log(">>> YOUR TURN! Press 1-9 to make a move");
            }
        };
        
        // 游戏开始
        room.OnMessage<GameStartData>("game_start", (data) =>
        {
            Debug.Log($"\n🎮 Game Started!");
            Debug.Log($"Player X: {data.PlayerX}");
            Debug.Log($"Player O: {data.PlayerO}");
        });
        
        // 玩家移动
        room.OnMessage<PlayerMoveData>("player_move", (data) =>
        {
            Debug.Log($"\n▶ {data.UserId} placed '{data.Symbol}' at position {data.Position}");
        });
        
        // 游戏结束
        room.OnMessage<GameOverData>("game_over", (data) =>
        {
            Debug.Log($"\n🏁 Game Over!");
            if (data.Winner != null)
            {
                Debug.Log($"Winner: {data.Winner} ({data.WinningSymbol})");
                if (data.Winner == client.UserId)
                {
                    Debug.Log("🎉 YOU WIN!");
                }
                else
                {
                    Debug.Log("😢 YOU LOSE!");
                }
            }
            else
            {
                Debug.Log("🤝 It's a DRAW!");
            }
        });
        
        // 错误处理
        room.OnMessage<ErrorData>("error", (data) =>
        {
            Debug.LogError($"✗ Error: {data.Message}");
        });
    }
    
    private void MakeMove(int position)
    {
        if (!isMyTurn)
        {
            Debug.LogWarning("Not your turn!");
            return;
        }
        
        room.Send("move", new MoveMessage
        {
            Position = position
        });
        
        Debug.Log($"Sent move: position {position}");
        isMyTurn = false;
    }
    
    private void PrintBoard(string[] board)
    {
        if (board == null || board.Length != 9) return;
        
        Debug.Log("┌───┬───┬───┐");
        for (int row = 0; row < 3; row++)
        {
            string line = "│";
            for (int col = 0; col < 3; col++)
            {
                int index = row * 3 + col;
                string cell = string.IsNullOrEmpty(board[index]) ? " " : board[index];
                line += $" {cell} │";
            }
            Debug.Log(line);
            if (row < 2) Debug.Log("├───┼───┼───┤");
        }
        Debug.Log("└───┴───┴───┘");
    }
}

// ============ 数据结构 ============

[System.Serializable]
public class TicTacToeState
{
    public string[] Board = new string[9];
    public string Status; // waiting, playing, finished
    public string CurrentTurn;
    public string Winner;
    public List<PlayerSlot> Players = new List<PlayerSlot>();
}

[System.Serializable]
public class PlayerSlot
{
    public string UserId;
    public string Symbol; // X or O
}

[System.Serializable]
public class MoveMessage
{
    public int Position;
}

[System.Serializable]
public class GameStartData
{
    public string PlayerX;
    public string PlayerO;
}

[System.Serializable]
public class PlayerMoveData
{
    public string UserId;
    public int Position;
    public string Symbol;
}

[System.Serializable]
public class GameOverData
{
    public string Winner;
    public string WinningSymbol;
}

[System.Serializable]
public class ErrorData
{
    public string Message;
}
