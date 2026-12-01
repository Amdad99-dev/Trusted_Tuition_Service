# Step 1: Find project files, skipping dependency and Git folders.
# Step 2: Copy each file path and its text to the clipboard.
# Step 3: Print a message after copying is complete.
Get-ChildItem -Recurse -File -Exclude package-lock.json,copy.ps1 | Where-Object { $_.FullName -notmatch "\\(node_modules|\.git)\\" } | ForEach-Object { $relPath = $_.FullName.Substring((Get-Location).Path.Length + 1); "==============================`nFILE PATH: $relPath`n==============================`n"; Get-Content $_.FullName -Raw; "`n`n" } | Set-Clipboard; Write-Host "Project code with relative paths copied to clipboard!" -ForegroundColor Green
