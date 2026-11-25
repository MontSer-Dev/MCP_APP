# Aviso del vigilante de monitorizacion (Parte 9, B1; docs/monitorizacion.md).
# Muestra una notificacion de Windows con las API que trae el sistema (WinRT ToastNotificationManager), sin
# modulos de terceros. Si falla, usa msg.exe. El mensaje solo lleva el proyecto, nombres de senales y numeros.
# Uso: powershell.exe -NoProfile -File avisar.ps1 -Mensaje "mcp-app-pruebas: 5xx: 1"
param(
  [Parameter(Mandatory = $true)]
  [ValidateLength(1, 500)]
  [string]$Mensaje
)

$ErrorActionPreference = 'Stop'
$titulo = 'MCP App: monitorizacion'

try {
  [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
  $texto = [System.Security.SecurityElement]::Escape($Mensaje)
  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
  $xml.LoadXml("<toast><visual><binding template=""ToastGeneric""><text>$titulo</text><text>$texto</text></binding></visual></toast>")
  # Identificador de aplicacion de Windows PowerShell, registrado por el sistema.
  $aplicacion = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
  $aviso = [Windows.UI.Notifications.ToastNotification]::new($xml)
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($aplicacion).Show($aviso)
}
catch {
  & msg.exe $env:USERNAME /TIME:300 "$titulo - $Mensaje"
}
