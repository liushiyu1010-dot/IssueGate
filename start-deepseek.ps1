$ErrorActionPreference = "Stop"

# Check before prompting for a key or making billable model validation calls.
$existingHealth = $null
try {
    $existingHealth = Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/health" -TimeoutSec 3
}
catch {
    $existingHealth = $null
}
if ($existingHealth.service -eq "IssueGate" -and $existingHealth.status -eq "ok") {
    Write-Host "IssueGate 已在运行，无需重复启动或输入 API Key。" -ForegroundColor Green
    Write-Host "请刷新作品集页面：http://127.0.0.1:4173/" -ForegroundColor Green
    return
}

$portListener = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
if ($portListener) {
    throw "8000 端口已被占用，但未检测到健康的 IssueGate 服务。请先检查占用程序或原后端窗口，再重新启动；本次未调用模型验证。"
}

$pythonExe = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
if (-not (Test-Path -LiteralPath $pythonExe)) {
    throw "未找到项目虚拟环境：$pythonExe"
}

$secureKey = Read-Host "请输入新创建的 DeepSeek API Key（输入内容不会显示）" -AsSecureString
$keyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)

try {
    $plainKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPointer)
    if ([string]::IsNullOrWhiteSpace($plainKey)) {
        throw "DeepSeek API Key 不能为空"
    }

    $env:OPENAI_API_KEY = $plainKey.Trim()
    $env:OPENAI_MODEL = "deepseek-flash"
    $env:OPENAI_BASE_URL = "https://api.deepseek.com"
    $env:DEEPSEEK_API_KEY = $env:OPENAI_API_KEY
    $env:DEEPSEEK_MODEL = $env:OPENAI_MODEL
    $env:DEEPSEEK_BASE_URL = $env:OPENAI_BASE_URL

    $verifiedModels = [System.Collections.Generic.List[string]]::new()
    $validationErrors = [System.Collections.Generic.List[string]]::new()
    foreach ($candidateModel in @("deepseek-flash", "deepseek-v4-pro")) {
        $checkBody = @{
            model = $candidateModel
            response_format = @{ type = "json_object" }
            messages = @(
                @{ role = "system"; content = "Return one JSON object only." },
                @{ role = "user"; content = 'Return {"status":"ok"}.' }
            )
            max_tokens = 2048
            stream = $false
        } | ConvertTo-Json -Depth 5

        try {
            $checkResult = Invoke-RestMethod `
                -Method Post `
                -Uri "$($env:OPENAI_BASE_URL)/chat/completions" `
                -Headers @{ Authorization = "Bearer $($env:OPENAI_API_KEY)" } `
                -ContentType "application/json; charset=utf-8" `
                -Body $checkBody `
                -TimeoutSec 120
            if (-not $checkResult.choices -or $checkResult.choices.Count -eq 0) {
                throw "DeepSeek 返回内容无效"
            }
            $checkContent = $checkResult.choices[0].message.content
            $null = $checkContent | ConvertFrom-Json -ErrorAction Stop
            $verifiedModels.Add($candidateModel)
            Write-Host "DeepSeek 模型连接验证成功：$candidateModel" -ForegroundColor Green
        }
        catch {
            $statusCode = $null
            if ($_.Exception.Response) {
                try { $statusCode = [int]$_.Exception.Response.StatusCode } catch { $statusCode = $null }
            }
            $reason = switch ($statusCode) {
                401 { "API Key 无效或已失效" }
                402 { "账号余额不足" }
                403 { "当前账号无权使用该模型" }
                404 { "模型名称或 API 地址不可用" }
                429 { "DeepSeek API 请求过于频繁" }
                default { if ($statusCode) { "DeepSeek API 返回 HTTP $statusCode" } else { "无法连接 DeepSeek API" } }
            }
            $validationErrors.Add("${candidateModel}: $reason")
            Write-Warning "${candidateModel} 启动测试未通过：$reason。网页将重新读取账号模型列表。"
        }
    }

    if ($verifiedModels.Count -eq 0) {
        throw "DeepSeek 启动验证失败：$($validationErrors -join '；')。IssueGate 未启动，请修正后重试。"
    }
    $env:OPENAI_MODEL = $verifiedModels[0]
    $env:DEEPSEEK_MODEL = $verifiedModels[0]
    $env:ISSUEGATE_AVAILABLE_MODELS = $verifiedModels -join ","

    Write-Host "DeepSeek 配置已加载，正在启动 IssueGate：http://127.0.0.1:8000" -ForegroundColor Green
    & $pythonExe -m uvicorn issuegate.api:app --host 127.0.0.1 --port 8000
    exit $LASTEXITCODE
}
finally {
    if ($keyPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPointer)
    }
    Remove-Item Env:OPENAI_API_KEY -ErrorAction SilentlyContinue
    Remove-Item Env:DEEPSEEK_API_KEY -ErrorAction SilentlyContinue
    Remove-Item Env:ISSUEGATE_AVAILABLE_MODELS -ErrorAction SilentlyContinue
    $plainKey = $null
}
