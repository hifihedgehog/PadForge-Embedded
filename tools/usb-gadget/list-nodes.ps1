# Lists the device nodes present for one vendor and product ID, with status,
# problem code, device class, name and driver service.
# Usage: list-nodes.ps1 VID PID, both as four hex digits.
param([Parameter(Mandatory = $true)][string]$Vid, [Parameter(Mandatory = $true)][string]$Productid)
$pattern = 'VID_' + $Vid.ToUpper() + '&PID_' + $Productid.ToUpper()
Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -like ('*' + $pattern + '*') } | ForEach-Object {
    $service = (Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName DEVPKEY_Device_Service -ErrorAction SilentlyContinue).Data
    $problem = (Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName DEVPKEY_Device_ProblemCode -ErrorAction SilentlyContinue).Data
    "$($_.InstanceId): status $($_.Status), problem $problem, class $($_.Class), name '$($_.FriendlyName)', service $service"
}
