using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

namespace SoldierTowerDesktop
{
    static class Program
    {
        private const int DefaultPort = 8765;
        private const string ServerScriptWsl = "/home/cylee/soldier-tower/server.py";
        private const string ServerUrlFileName = "server_url.txt";

        [STAThread]
        static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            // Enable TLS 1.2 (3072) & TLS 1.3 (12288) on .NET 4.x for Render / Cloudflare HTTPS
            try
            {
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)12288;
            }
            catch
            {
                try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; } catch { }
            }

            int port = DefaultPort;
            bool forceLocal = false;
            string remoteUrl = null;

            for (int i = 0; i < args.Length; i++)
            {
                string a = (args[i] ?? "").Trim();
                if (a.Equals("--local", StringComparison.OrdinalIgnoreCase))
                {
                    forceLocal = true;
                }
                else if (a.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                         a.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                {
                    remoteUrl = a.TrimEnd('/');
                }
                else
                {
                    int parsed;
                    if (int.TryParse(a, out parsed) && parsed >= 1024 && parsed <= 65535)
                        port = parsed;
                }
            }

            if (!forceLocal && string.IsNullOrEmpty(remoteUrl))
            {
                remoteUrl = ReadConfiguredServerUrl();
            }

            string appUrl = null;
            Process backendProc = null;

            try
            {
                if (!string.IsNullOrEmpty(remoteUrl))
                {
                    string remoteHealth = remoteUrl + "/api/health";
                    if (IsServerAlive(remoteHealth, 2500))
                    {
                        appUrl = remoteUrl + "/";
                    }
                    else
                    {
                        // Wake up Render free-tier / sleeping cloud server with sleek progress dialog
                        WakeResult wake = WakeCloudServer(remoteUrl);
                        if (wake == WakeResult.Ready)
                        {
                            appUrl = remoteUrl + "/";
                        }
                        else if (wake == WakeResult.FallbackLocal)
                        {
                            remoteUrl = null;
                        }
                        else
                        {
                            return; // User cancelled
                        }
                    }
                }

                if (string.IsNullOrEmpty(appUrl))
                {
                    // Local mode: start embedded WSL Python multiplayer engine if needed
                    string healthUrl = "http://127.0.0.1:" + port + "/api/health";
                    appUrl = "http://127.0.0.1:" + port + "/";
                    if (!IsServerAlive(healthUrl, 600))
                    {
                        backendProc = StartLocalEngine(port);
                        bool ready = false;
                        for (int i = 0; i < 40; i++)
                        {
                            Thread.Sleep(150);
                            if (IsServerAlive(healthUrl, 600))
                            {
                                ready = true;
                                break;
                            }
                        }
                        if (!ready)
                        {
                            MessageBox.Show(
                                "솔저타워 게임 엔진을 시작하지 못했습니다.\nWSL2 Python3 환경을 확인해 주세요.",
                                "Soldier Tower 3D",
                                MessageBoxButtons.OK,
                                MessageBoxIcon.Error
                            );
                            return;
                        }
                    }
                }

                // Launch dedicated frameless GPU-accelerated Desktop App Window (no URL bar, no browser tabs!)
                string runtimeExe = FindAppRuntime();
                if (string.IsNullOrEmpty(runtimeExe))
                {
                    MessageBox.Show(
                        "Microsoft Edge 또는 Chrome 앱 런타임을 찾을 수 없습니다.",
                        "Soldier Tower 3D",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }

                string profileDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "SoldierTower3D",
                    "AppProfile"
                );
                Directory.CreateDirectory(profileDir);

                string runtimeArgs = string.Format(
                    "--app={0} --window-size=1560,920 --window-position=80,40 --user-data-dir=\"{1}\" " +
                    "--no-first-run --no-default-browser-check --disable-extensions --disable-sync " +
                    "--disable-features=msEdgeSidebarV2,Translate --enable-webgl --ignore-gpu-blocklist",
                    appUrl,
                    profileDir
                );

                var psi = new ProcessStartInfo
                {
                    FileName = runtimeExe,
                    Arguments = runtimeArgs,
                    UseShellExecute = false
                };

                using (var appProc = Process.Start(psi))
                {
                    if (appProc != null)
                    {
                        appProc.WaitForExit();
                    }
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("실행 오류: " + ex.Message, "Soldier Tower 3D", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            finally
            {
                if (backendProc != null)
                {
                    try
                    {
                        if (!backendProc.HasExited) backendProc.Kill();
                    }
                    catch { }
                    backendProc.Dispose();
                }
            }
        }

        enum WakeResult { Ready, FallbackLocal, Cancelled }
        private static volatile bool _stopWakePolling = false;

        static string ReadConfiguredServerUrl()
        {
            try
            {
                string exeDir = AppDomain.CurrentDomain.BaseDirectory;
                string cfgPath = Path.Combine(exeDir, ServerUrlFileName);
                if (!File.Exists(cfgPath)) return null;
                string[] lines = File.ReadAllLines(cfgPath);
                for (int i = 0; i < lines.Length; i++)
                {
                    string line = (lines[i] ?? "").Trim();
                    if (line.Length == 0 || line.StartsWith("#")) continue;
                    if (line.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                        line.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                    {
                        return line.TrimEnd('/');
                    }
                }
            }
            catch { }
            return null;
        }

        static WakeResult WakeCloudServer(string remoteUrl)
        {
            WakeResult result = WakeResult.Cancelled;
            _stopWakePolling = false;

            using (Form form = new Form())
            {
                form.Text = "Soldier Tower 3D — 24시간 서버 연결 중";
                form.Size = new Size(460, 210);
                form.StartPosition = FormStartPosition.CenterScreen;
                form.FormBorderStyle = FormBorderStyle.FixedDialog;
                form.MaximizeBox = false;
                form.MinimizeBox = false;
                form.BackColor = Color.FromArgb(15, 23, 42);
                form.ForeColor = Color.FromArgb(241, 245, 249);

                Label title = new Label();
                title.Text = "솔저타워 24시간 클라우드 서버에 연결하는 중...";
                title.Font = new Font("Malgun Gothic", 11f, FontStyle.Bold);
                title.ForeColor = Color.FromArgb(250, 204, 21);
                title.Location = new Point(22, 20);
                title.Size = new Size(410, 26);

                Label sub = new Label();
                sub.Text = "서버 주소: " + remoteUrl + "\n무료 클라우드 절전 해제 시 최대 30~50초 소요될 수 있습니다.";
                sub.Font = new Font("Malgun Gothic", 8.5f, FontStyle.Regular);
                sub.ForeColor = Color.FromArgb(148, 163, 184);
                sub.Location = new Point(22, 50);
                sub.Size = new Size(410, 38);

                ProgressBar bar = new ProgressBar();
                bar.Style = ProgressBarStyle.Marquee;
                bar.MarqueeAnimationSpeed = 28;
                bar.Location = new Point(22, 96);
                bar.Size = new Size(400, 18);

                Label status = new Label();
                status.Text = "응답 대기 중... (0초)";
                status.Font = new Font("Malgun Gothic", 8.5f, FontStyle.Regular);
                status.ForeColor = Color.FromArgb(186, 230, 253);
                status.Location = new Point(22, 122);
                status.Size = new Size(210, 22);

                Button btnLocal = new Button();
                btnLocal.Text = "로컬 모드로 실행";
                btnLocal.Font = new Font("Malgun Gothic", 8.5f, FontStyle.Bold);
                btnLocal.BackColor = Color.FromArgb(51, 65, 85);
                btnLocal.ForeColor = Color.White;
                btnLocal.FlatStyle = FlatStyle.Flat;
                btnLocal.Location = new Point(236, 122);
                btnLocal.Size = new Size(118, 30);
                btnLocal.Click += delegate
                {
                    result = WakeResult.FallbackLocal;
                    _stopWakePolling = true;
                    form.Close();
                };

                Button btnCancel = new Button();
                btnCancel.Text = "취소";
                btnCancel.Font = new Font("Malgun Gothic", 8.5f, FontStyle.Regular);
                btnCancel.BackColor = Color.FromArgb(30, 41, 59);
                btnCancel.ForeColor = Color.FromArgb(203, 213, 225);
                btnCancel.FlatStyle = FlatStyle.Flat;
                btnCancel.Location = new Point(360, 122);
                btnCancel.Size = new Size(62, 30);
                btnCancel.Click += delegate
                {
                    result = WakeResult.Cancelled;
                    _stopWakePolling = true;
                    form.Close();
                };

                form.Controls.Add(title);
                form.Controls.Add(sub);
                form.Controls.Add(bar);
                form.Controls.Add(status);
                form.Controls.Add(btnLocal);
                form.Controls.Add(btnCancel);

                DateTime started = DateTime.UtcNow;
                string healthUrl = remoteUrl + "/api/health";

                System.Windows.Forms.Timer uiTimer = new System.Windows.Forms.Timer();
                uiTimer.Interval = 500;
                uiTimer.Tick += delegate
                {
                    int sec = (int)(DateTime.UtcNow - started).TotalSeconds;
                    status.Text = "서버 깨우는 중... (" + sec + "초)";
                    if (sec >= 75 && !_stopWakePolling)
                    {
                        _stopWakePolling = true;
                        uiTimer.Stop();
                        DialogResult dr = MessageBox.Show(
                            "클라우드 서버 응답이 지연되고 있습니다.\n로컬 서버 모드로 대신 실행할까요?",
                            "Soldier Tower 3D",
                            MessageBoxButtons.YesNo,
                            MessageBoxIcon.Warning
                        );
                        result = (dr == DialogResult.Yes) ? WakeResult.FallbackLocal : WakeResult.Cancelled;
                        form.Close();
                    }
                };
                uiTimer.Start();

                Thread worker = new Thread(delegate()
                {
                    while (!_stopWakePolling)
                    {
                        if (IsServerAlive(healthUrl, 5000))
                        {
                            result = WakeResult.Ready;
                            _stopWakePolling = true;
                            try
                            {
                                form.BeginInvoke((MethodInvoker)delegate { form.Close(); });
                            }
                            catch { }
                            return;
                        }
                        Thread.Sleep(1500);
                    }
                });
                worker.IsBackground = true;
                worker.Start();

                form.FormClosed += delegate
                {
                    _stopWakePolling = true;
                    uiTimer.Stop();
                };

                Application.Run(form);
            }

            return result;
        }

        static bool IsServerAlive(string url, int timeoutMs)
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(url);
                req.Timeout = timeoutMs;
                req.ReadWriteTimeout = timeoutMs;
                req.Method = "GET";
                req.UserAgent = "SoldierTower3D-Launcher/1.0";
                using (var resp = (HttpWebResponse)req.GetResponse())
                {
                    return resp.StatusCode == HttpStatusCode.OK;
                }
            }
            catch
            {
                return false;
            }
        }

        static Process StartLocalEngine(int port)
        {
            var psi = new ProcessStartInfo
            {
                FileName = "wsl.exe",
                Arguments = string.Format("-e python3 {0} --host 0.0.0.0 --port {1}", ServerScriptWsl, port),
                CreateNoWindow = true,
                UseShellExecute = false,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            return Process.Start(psi);
        }

        static string FindAppRuntime()
        {
            string[] candidates = new[]
            {
                @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files\Google\Chrome\Application\chrome.exe",
                @"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
            };
            foreach (string path in candidates)
            {
                if (File.Exists(path)) return path;
            }
            return null;
        }
    }
}
