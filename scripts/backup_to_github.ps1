<#
.SYNOPSIS
    Periodic backup script to commit and push code, docs, and notes to GitHub.
.DESCRIPTION
    Stages tracked and new allowed files (respecting .gitignore), creates a
    timestamped commit when changes exist, and pushes to origin/<current-branch>.
#>
param(
    [string]$Message = ""
)

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $RepoRoot

$LogDir = Join-Path $RepoRoot "logs"
if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}
$LogFile = Join-Path $LogDir "backup.log"

function Write-Log {
    param([string]$Text)
    $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $line = "[$ts] $Text"
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
    Write-Output $line
}

try {
    $branch = (git rev-parse --abbrev-ref HEAD).Trim()
    if (-not $branch -or $branch -eq "HEAD") {
        throw "Detached HEAD state; cannot determine branch to push."
    }

    git add -A

    $changes = git status --porcelain
    if ($changes) {
        $changedCount = ($changes | Measure-Object).Count
        if ([string]::IsNullOrWhiteSpace($Message)) {
            $stamp = Get-Date -Format "yyyy-MM-dd HH:mm"
            $commitMsg = "backup: auto-save $stamp ($changedCount files)"
        } else {
            $commitMsg = $Message
        }

        git commit -m $commitMsg | Out-Null
        Write-Log "Committed $changedCount file(s) on branch '$branch': $commitMsg"
    } else {
        Write-Log "No local changes on branch '$branch'."
    }

    # Push if remote branch does not exist yet or local is ahead
    $ahead = $true
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $upstream = git rev-parse --abbrev-ref "@{u}" 2>$null
    $hasUpstream = ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace($upstream))
    $ErrorActionPreference = $prevPref

    if ($hasUpstream) {
        $aheadCount = (git rev-list --count "$upstream..HEAD").Trim()
        $ahead = ([int]$aheadCount -gt 0)
    }

    if ($ahead) {
        git push -u origin $branch
        if ($LASTEXITCODE -ne 0) {
            throw "git push failed with exit code $LASTEXITCODE"
        }
        Write-Log "Pushed branch '$branch' to origin."
    } else {
        Write-Log "Remote origin/$branch is already up to date."
    }
}
catch {
    Write-Log "ERROR: $($_.Exception.Message)"
    exit 1
}
