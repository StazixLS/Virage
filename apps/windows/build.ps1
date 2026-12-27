# Fabrique site\telecharger\Virage-Windows.exe.
# -WebView2 : dossier du paquet NuGet Microsoft.Web.WebView2 (1.0.4402.50) déplié.
param([Parameter(Mandatory)][string]$WebView2)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot; $out = Join-Path $here 'sortie'; $csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$pkg = (Resolve-Path $WebView2).Path; $lib = "$pkg\lib\net462"; $dl = Join-Path $here '..\..\site\telecharger'
New-Item -ItemType Directory -Force $out, $dl | Out-Null
Copy-Item "$lib\Microsoft.Web.WebView2.Core.dll", "$lib\Microsoft.Web.WebView2.WinForms.dll", "$pkg\runtimes\win-x64\native\WebView2Loader.dll", "$here\projet.ico", "$here\bug.ico" $out
Copy-Item "$pkg\LICENSE.txt" "$out\LICENCE-WebView2.txt"
$common = '/nologo', '/codepage:65001', '/optimize+', '/target:winexe', '/platform:x64', "/win32icon:$here\virage.ico", "/win32manifest:$here\app.manifest"
& $csc @common "/out:$out\Virage.exe" "/r:$out\Microsoft.Web.WebView2.Core.dll" "/r:$out\Microsoft.Web.WebView2.WinForms.dll" "$here\Virage.cs"; if ($LASTEXITCODE) { throw 'Virage.cs' }
$res = 'Virage.exe', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll', 'projet.ico', 'bug.ico', 'LICENCE-WebView2.txt' | ForEach-Object { "/resource:$out\$_,$_" }
& $csc @common "/out:$dl\Virage-Windows.exe" /r:Microsoft.CSharp.dll @res "$here\Installateur.cs"; if ($LASTEXITCODE) { throw 'Installateur.cs' }
Get-Item "$dl\Virage-Windows.exe" | Select-Object Name, Length
