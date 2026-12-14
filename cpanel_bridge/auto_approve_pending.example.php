<?php
/**
 * MukiSoft Stock AI — Standalone 1-Minute cPanel Payment Reconciliation Worker (Example)
 * Copy to cpanel_bridge/auto_approve_pending.php and fill in your credentials.
 *
 * cPanel Cron Job (Every 1 Minute):
 *   * * * * * /usr/local/bin/php -q /home/YOUR_CPANEL_USER/public_html/auto_approve_pending.php >/dev/null 2>&1
 * Or protected HTTP Cron URL:
 *   https://payment.skillproof.top/auto_approve_pending.php?cron_key=CHANGE_ME_CRON_SECRET
 */

declare(strict_types=1);

define('SUPABASE_URL', 'https://YOUR_PROJECT_REF.supabase.co');
define('SUPABASE_SERVICE_ROLE_KEY', 'YOUR_SUPABASE_SERVICE_ROLE_KEY');
define('GATEWAY_BASE_URL', 'https://payment.skillproof.top/index.php');
define('CRON_SECRET_KEY', 'CHANGE_ME_CRON_SECRET');

/**
 * Perform an HTTP request via cURL and return [httpCode, decodedArray, rawBody, error].
 *
 * @param string $method
 * @param string $url
 * @param array<int, string> $headers
 * @param string|null $jsonBody
 * @return array{0:int, 1:array<string, mixed>|array<int, mixed>|null, 2:string, 3:string}
 */
function httpRequestJson(string $method, string $url, array $headers = [], ?string $jsonBody = null): array
{
    $ch = curl_init($url);
    $opts = [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_TIMEOUT => 15,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
    ];
    if ($jsonBody !== null) {
        $opts[CURLOPT_POSTFIELDS] = $jsonBody;
    }
    curl_setopt_array($ch, $opts);

    $rawBody = curl_exec($ch);
    $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($rawBody === false) {
        return [$httpCode, null, '', $curlErr !== '' ? $curlErr : 'cURL request failed'];
    }

    $clean = ltrim((string) $rawBody, "\xEF\xBB\xBF \t\r\n");
    $decoded = json_decode($clean, true);
    if (!is_array($decoded)) {
        return [$httpCode, null, (string) $rawBody, 'Invalid JSON response'];
    }

    return [$httpCode, $decoded, (string) $rawBody, ''];
}

function getBstTimestamp(): string
{
    try {
        $dt = new DateTimeImmutable('now', new DateTimeZone('Asia/Dhaka'));
        return $dt->format(DateTimeInterface::ATOM);
    } catch (Exception $e) {
        return gmdate('c');
    }
}

$isCli = (php_sapi_name() === 'cli');
if (!$isCli) {
    header('Content-Type: application/json; charset=UTF-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');

    $providedKey = isset($_GET['cron_key']) ? (string) $_GET['cron_key'] : '';
    if ($providedKey === '' || !hash_equals(CRON_SECRET_KEY, $providedKey)) {
        http_response_code(403);
        echo json_encode([
            'ok' => false,
            'error' => 'Forbidden: invalid cron_key',
            'timestamp_bst' => getBstTimestamp(),
        ]);
        exit;
    }
}

$supabaseHeaders = [
    'apikey: ' . SUPABASE_SERVICE_ROLE_KEY,
    'Authorization: Bearer ' . SUPABASE_SERVICE_ROLE_KEY,
    'Accept: application/json',
    'Content-Type: application/json',
];

// 1. Fetch oldest pending payment requests (up to 50 per run)
$listUrl = rtrim(SUPABASE_URL, '/') . '/rest/v1/payment_requests?status=eq.pending&order=created_at.asc&limit=50';
[$listCode, $pendingRows, $listRaw, $listErr] = httpRequestJson('GET', $listUrl, $supabaseHeaders);

if ($listCode < 200 || $listCode >= 300 || !is_array($pendingRows)) {
    if (!$isCli) {
        http_response_code(502);
    }
    echo json_encode([
        'ok' => false,
        'error' => 'Failed to fetch pending payment_requests from Supabase',
        'http_code' => $listCode,
        'detail' => $listErr !== '' ? $listErr : substr($listRaw, 0, 200),
        'timestamp_bst' => getBstTimestamp(),
    ]) . PHP_EOL;
    exit;
}

$checkedCount = 0;
$approvedCount = 0;
$skippedCount = 0;

foreach ($pendingRows as $row) {
    if (!is_array($row) || empty($row['id'])) {
        continue;
    }
    $checkedCount++;

    $requestId = (string) $row['id'];

    // 2. Re-fetch single row by id right before claiming to prevent race conditions with manual admin approval
    $recheckUrl = rtrim(SUPABASE_URL, '/') . '/rest/v1/payment_requests?id=eq.' . rawurlencode($requestId)
        . '&select=id,status,trx_id,sender_number,final_amount_bdt&limit=1';
    [$recheckCode, $recheckRows] = httpRequestJson('GET', $recheckUrl, $supabaseHeaders);

    if ($recheckCode < 200 || $recheckCode >= 300 || !is_array($recheckRows) || empty($recheckRows[0])) {
        $skippedCount++;
        continue;
    }

    $freshRow = $recheckRows[0];
    if (($freshRow['status'] ?? '') !== 'pending') {
        $skippedCount++;
        continue;
    }

    $trxId = strtoupper(trim((string) ($freshRow['trx_id'] ?? '')));
    $senderNumber = trim((string) ($freshRow['sender_number'] ?? ''));
    $expectedAmount = (float) ($freshRow['final_amount_bdt'] ?? 0);

    if ($trxId === '' || $senderNumber === '') {
        $skippedCount++;
        continue;
    }

    // 3. Query payment gateway (index.php) to verify and claim matching transaction
    $gatewayUrl = GATEWAY_BASE_URL . '?verify=' . urlencode($trxId) . '&sender=' . urlencode($senderNumber) . '&claim=1';
    [$gwCode, $gwJson] = httpRequestJson('GET', $gatewayUrl, ['Accept: application/json']);

    if ($gwCode < 200 || $gwCode >= 300 || !is_array($gwJson)) {
        $skippedCount++;
        continue;
    }

    $gwStatus = strtolower(trim((string) ($gwJson['status'] ?? '')));
    $explicitFailure =
        (isset($gwJson['verified']) && $gwJson['verified'] === false) ||
        (isset($gwJson['success']) && $gwJson['success'] === false) ||
        in_array($gwStatus, ['not_found', 'failed', 'rejected', 'error', 'invalid'], true);

    $isVerified =
        !$explicitFailure &&
        (
            (isset($gwJson['verified']) && $gwJson['verified'] === true) ||
            $gwStatus === 'verified' ||
            (isset($gwJson['success']) && $gwJson['success'] === true) ||
            (isset($gwJson['claimed']) && $gwJson['claimed'] === true)
        );

    $rawAmount = $gwJson['amount'] ?? $gwJson['received_amount'] ?? $gwJson['paid_amount'] ?? 0;
    $paidAmount = (float) str_replace(',', '', trim((string) $rawAmount));

    if (!$isVerified || $paidAmount < $expectedAmount) {
        $skippedCount++;
        continue;
    }

    // 4. Atomically approve in Supabase via SECURITY DEFINER RPC using service_role
    $rpcUrl = rtrim(SUPABASE_URL, '/') . '/rest/v1/rpc/approve_verified_payment_request';
    $rpcPayload = json_encode([
        'p_request_id' => $requestId,
        'p_mode' => 'auto_cron',
    ]);
    [$rpcCode] = httpRequestJson('POST', $rpcUrl, $supabaseHeaders, $rpcPayload !== false ? $rpcPayload : '{}');

    if ($rpcCode >= 200 && $rpcCode < 300) {
        $approvedCount++;
    } else {
        $skippedCount++;
    }
}

echo json_encode([
    'ok' => true,
    'checked_count' => $checkedCount,
    'approved_count' => $approvedCount,
    'skipped_count' => $skippedCount,
    'timestamp_bst' => getBstTimestamp(),
]) . PHP_EOL;
