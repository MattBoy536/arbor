' Arbor launcher - double-cliquez pour lancer Arbor
' Demarre le serveur local en arriere-plan (aucune fenetre) et ouvre le navigateur.
' Si Arbor tourne deja, ouvre simplement le navigateur.

Option Explicit

Dim fso, shell, projDir, portFile, port, nodeExe, openBrowser, waited, ok, arg
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

projDir = fso.GetParentFolderName(WScript.ScriptFullName)
portFile = projDir & "\data\arbor.port"

openBrowser = True
For Each arg In WScript.Arguments
  If LCase(arg) = "/nobrowser" Then openBrowser = False
Next

' 1) Si un port connu repond, c'est qu'Arbor tourne deja -> ouvrir et sortir
port = ReadPortFile(portFile)
If port <> "" And IsArborUp(port) Then
  If openBrowser Then shell.Run "http://127.0.0.1:" & port
  WScript.Quit 0
End If

' 2) Demarrer le serveur en cache (fenetre invisible)
nodeExe = FindNode()
If nodeExe = "" Then
  MsgBox "Node.js n'est pas installe. Installez-le depuis https://nodejs.org puis relancez.", 16, "Arbor"
  WScript.Quit 1
End If
shell.CurrentDirectory = projDir
shell.Run """" & nodeExe & """ """ & projDir & "\server.mjs""", 0, False

' 3) Attendre que le port soit ecrit et que le serveur reponde (max ~15 s)
waited = 0
ok = False
Do
  WScript.Sleep 300
  waited = waited + 300
  port = ReadPortFile(portFile)
  If port <> "" And IsArborUp(port) Then
    ok = True
    Exit Do
  End If
Loop While waited < 15000

If Not ok Then
  MsgBox "Arbor n'a pas pu demarrer (Node.js introuvable ou port bloque).", 16, "Arbor"
  WScript.Quit 1
End If

If openBrowser Then shell.Run "http://127.0.0.1:" & port
WScript.Quit 0

' --- Fonctions ---

Function ReadPortFile(path)
  On Error Resume Next
  Dim stream
  ReadPortFile = ""
  If fso.FileExists(path) Then
    Set stream = fso.OpenTextFile(path, 1)
    ReadPortFile = Trim(stream.ReadAll())
    stream.Close
  End If
  On Error GoTo 0
End Function

Function IsArborUp(port)
  On Error Resume Next
  Dim http
  IsArborUp = False
  Set http = CreateObject("MSXML2.XMLHTTP")
  http.Open "GET", "http://127.0.0.1:" & port & "/api/state", False
  http.Send()
  If Err.Number = 0 And http.Status = 200 Then
    ' reponse JSON contenant le champ "tasks" => c'est bien Arbor, pas un autre serveur
    If InStr(http.responseText, """tasks""") > 0 Then IsArborUp = True
  End If
  On Error GoTo 0
End Function

Function FindNode()
  Dim candidates, c
  candidates = Array("C:\Program Files\nodejs\node.exe", "C:\Program Files (x86)\nodejs\node.exe", "node")
  For Each c In candidates
    If c = "node" Or fso.FileExists(c) Then
      FindNode = c
      Exit Function
    End If
  Next
  FindNode = ""
End Function
