<?php
/**
 * MukiSoft Stock AI — Optional CORS Bridge for cPanel Payment Gateway
 * Upload this file beside index.php on https://payment.skillproof.top/
 * (at https://payment.skillproof.top/verify_stock_payment.php).
 */

declare(strict_types=1);

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Accept');
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$rawVerify = $_GET['verify'] ?? $_POST['verify'] ?? $_GET['trx_id'] ?? $_POST['trx_id'] ?? '';
$rawSender = $_GET['sender'] ?? $_POST['sender'] ?? $_GET['sender_number'] ?? $_POST['sender_number'] ?? '';
$claimFlag = ($_GET['claim'] ?? $_POST['claim'] ?? '1') === '0' ? '0' : '1';

$trxId = strtoupper(trim((string) $rawVerify));
$sender = preg_replace('/\D+/', '', trim((string) $rawSender)) ?? '';

if (str_starts_with($sender, '8801') && strlen($sender) === 13) {
    $sender = substr($sender, 2);
} elseif (str_starts_with($sender, '1') && strlen($sender) === 10) {
    $sender = '0' . $sender;
}

if ($trxId === '' || !preg_match('/^[A-Z0-9_-]{4,64}$/', $trxId)) {
    http_response_code(422);
    echo json_encode([
        'verified' => false,
        'amount' => 0,
        'error' => 'Invalid Transaction ID (verify).',
    ]);
    exit;
}

if ($sender === '' || !preg_match('/^01[3-9][0-9]{8}$/', $sender)) {
    http_response_code(422);
    echo json_encode([
        'verified' => false,
        'amount' => 0,
        'error' => 'Invalid sender mobile number.',
    ]);
    exit;
}

$targetUrl = 'https://payment.skillproof.top/index.php?' . http_build_query([
    'verify' => $trxId,
    'sender' => $sender,
    'claim' => $claimFlag,
]);

$ch = curl_init($targetUrl);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_CONNECTTIMEOUT => 5,
    CURLOPT_TIMEOUT => 10,
    CURLOPT_HTTPHEADER => ['Accept: application/json'],
]);

$responseBody = curl_exec($ch);
$httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
$curlErr = curl_error($ch);
curl_close($ch);

if ($responseBody === false || $httpCode >= 500 || $httpCode === 0) {
    http_response_code(502);
    echo json_encode([
        'verified' => false,
        'amount' => 0,
        'error' => $curlErr !== '' ? 'Gateway unreachable.' : 'Upstream gateway error.',
    ]);
    exit;
}

$cleanBody = ltrim((string) $responseBody, "\xEF\xBB\xBF \t\r\n");
$decoded = json_decode($cleanBody, true);

if (!is_array($decoded)) {
    http_response_code(502);
    echo json_encode([
        'verified' => false,
        'amount' => 0,
        'error' => 'Invalid JSON returned from payment gateway.',
    ]);
    exit;
}

$status = strtolower(trim((string) ($decoded['status'] ?? '')));
$explicitFail =
    ($decoded['verified'] ?? null) === false ||
    ($decoded['success'] ?? null) === false ||
    in_array($status, ['not_found', 'failed', 'rejected', 'error', 'invalid'], true);

$isVerified = !$explicitFail && (
    ($decoded['verified'] ?? null) === true ||
    $status === 'verified' ||
    ($decoded['success'] ?? null) === true ||
    ($decoded['claimed'] ?? null) === true
);

$rawAmount = $decoded['amount'] ?? $decoded['received_amount'] ?? $decoded['paid_amount'] ?? 0;
$amount = is_numeric($rawAmount) ? (float) $rawAmount : 0.0;

http_response_code(200);
echo json_encode([
    'verified' => $isVerified,
    'amount' => $amount,
    'status' => $decoded['status'] ?? ($isVerified ? 'verified' : 'not_found'),
    'claimed' => $decoded['claimed'] ?? $isVerified,
]);
