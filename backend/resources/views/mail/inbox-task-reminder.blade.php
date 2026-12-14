<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Task reminder from Ikuyo</title></head>
<body>
    <h1>Task reminder</h1>
    <p><strong>{{ $taskTitle }}</strong> in {{ $tripTitle }} is due {{ $dueDate }} ({{ $timeZone }}).</p>
    <p><a href="{{ $taskUrl }}">Open task in Ikuyo</a></p>
    <p><a href="{{ $accountUrl }}">Manage reminder emails</a></p>
</body>
</html>
