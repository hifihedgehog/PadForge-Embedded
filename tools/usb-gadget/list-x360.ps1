# Lists the device nodes Windows made for the test Xbox 360 pad (vendor 045E,
# product 028E), with status, problem code, device class, name and driver service.
Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -match 'VID_045E&PID_028E' } | ForEach-Object {
    $service = (Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName DEVPKEY_Device_Service -ErrorAction SilentlyContinue).Data
    $problem = (Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName DEVPKEY_Device_ProblemCode -ErrorAction SilentlyContinue).Data
    "$($_.InstanceId): status $($_.Status), problem $problem, class $($_.Class), name '$($_.FriendlyName)', service $service"
}
