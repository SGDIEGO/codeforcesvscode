import { execFile } from 'node:child_process';

/**
 * Chrome se lanza fuera de pantalla (`-32000,-32000`), pero Windows sigue
 * mostrando el boton en la barra de tareas. Este vigilante aplica
 * `ShowWindow(SW_HIDE)` a las ventanas del proceso mientras Chrome termina de
 * crearlas, sin tocar el resto de ventanas del usuario.
 */
export function shouldHideBrowserWindow(
  platform: NodeJS.Platform,
  pid: number | undefined,
): boolean {
  return platform === 'win32' && typeof pid === 'number' && pid > 0;
}

export function buildHiderScript(pid: number): string {
  return `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class CodeforcesWindowHider
{
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr extraData);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int command);

    public static int Hide(uint target)
    {
        int hidden = 0;
        EnumWindows((hWnd, lParam) =>
        {
            uint processId;
            GetWindowThreadProcessId(hWnd, out processId);
            if (processId == target && IsWindowVisible(hWnd))
            {
                ShowWindow(hWnd, 0);
                hidden++;
            }
            return true;
        }, IntPtr.Zero);
        return hidden;
    }
}
'@

$deadline = [DateTime]::UtcNow.AddSeconds(10)
while ([DateTime]::UtcNow -lt $deadline) {
    [CodeforcesWindowHider]::Hide(${pid}) | Out-Null
    Start-Sleep -Milliseconds 120
}
`;
}

export function hideBrowserWindows(
  pid: number | undefined,
  log?: (line: string) => void,
): void {
  if (!shouldHideBrowserWindow(process.platform, pid) || pid === undefined) {
    return;
  }

  const encoded = Buffer.from(buildHiderScript(pid), 'utf16le').toString('base64');
  execFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { windowsHide: true, timeout: 20000 },
    (error) => {
      if (error) {
        log?.(`[browser] no se pudo ocultar la ventana: ${error.message}`);
      }
    },
  );
}
