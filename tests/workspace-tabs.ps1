param(
    [Parameter(Mandatory)][string]$FirstSpace,
    [Parameter(Mandatory)][string]$SecondSpace
)
$ErrorActionPreference = 'Stop'

function Invoke-Herdr {
    $output = herdr-app @args | Out-String
    if ($LASTEXITCODE -ne 0) { throw $output }
    $output | ConvertFrom-Json
}

function Open-SwiftCode($space) {
    Invoke-Herdr do space.select --id $space | Out-Null
    $output = herdr-app do mod.open --name swiftcode-launcher | Out-String
    if ($LASTEXITCODE -ne 0) {
        throw "SwiftCode must open in space $space. Herdr returned $output"
    }
    $deadline = [DateTime]::UtcNow.AddSeconds(5)
    do {
        $layout = Invoke-Herdr ls
        $target = $layout.spaces | Where-Object id -eq $space
        $tabs = @($target.tabs | Where-Object name -eq SwiftCode)
        $status = Invoke-Herdr status
        if ($tabs.Count -gt 1) { throw "Multiple SwiftCode tabs in $space" }
        if ($tabs.Count -eq 1 -and $status.tab -eq $tabs[0].id) { return $status.tab }
        Start-Sleep -Milliseconds 100
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "SwiftCode did not select its tab in $space"
}

$first = Open-SwiftCode $FirstSpace
$second = Open-SwiftCode $SecondSpace
if ($first -eq $second) { throw 'Spaces must have separate SwiftCode tabs' }
if ((Open-SwiftCode $FirstSpace) -ne $first) { throw 'Reopening changed the first tab' }
'SwiftCode reuses its own tab in each space.'
