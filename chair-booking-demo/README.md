# Oyudent Clinic Desk

This Windows demo uses four fictional rooms and dentists. Bookings and secretary searches run on this PC without a paid AI service. No Hospital appointment, patient record or bill is created. Use fictional details only.

## Try a visit

1. Extract the full folder and open **Oyudent-Chairs.exe**. Keep the app folder and its DLLs beside the executable. Use Windows x64 with Microsoft Edge WebView2 Runtime.
2. Leave **Consultation** at **10:00**. In the initial sample, chair A is available and B is occupied. The demo allows simulated times throughout the day.
3. Select B. **Find a time** offers the earliest feasible alternatives, including the room and dentist for each. You can also select another chair, doctor or start time directly.
4. Review the room, dentist, service and time. Choose **Confirm**. The next person using the same demo profile can see the new booking, so use fictional visits only.
5. Open **My bookings** to move or cancel it. A change keeps the original booking until you confirm. **Chair usage** separates the selected day's sample time from your own bookings.

Drag the clinic floor to rotate and tilt. Use the plus and minus controls to zoom around the selected room. Select **Plan** to look straight down, then **3D** to restore the starting angle. Keyboard users can choose a room beneath the map or focus the model and use the arrow keys, +, − and Home. **МН** and **EN** switch languages.

## Availability

The first possible start is 09:00 and the last is 17:00, in 30-minute steps. Visits must end by 18:00. Lunch runs from 13:00 to 14:00. The entire procedure must fit on both the chair and dentist schedules. When you change rooms the default dentist changes with it. If you choose a specific dentist, that choice stays until you choose **Use room dentist**.

The app saves confirmed visits and language in the local WebView2 profile beside the executable. A fresh extraction in another location gets its own sample clinic. There is no multi-PC synchronization.

## Ask the secretary

Choose **AI Secretary** or press **Ctrl J**. Try “Earliest cleaning tomorrow morning”, “Маргааш 10:00 цагт Ану эмчид зөвлөгөө авах”, “How busy is tomorrow?” or “My bookings”. You can also tap one of the suggested questions. Choose a time to review it, then confirm to save. The offline classifier recognizes common scheduling requests in English and Mongolian. It checks both calendars before offering times. It has no access to clinical records. The conversation stays in memory until you clear it or close the app.

## Try the lab dashboard

Choose **Equipment** or run **Equipment\Oyudent-Monitor.exe** separately. Each device has its own settings and timeline. The screen shows a mill, a 3D printer and a sintering furnace together. By default they are three simulators. Select the mill, choose **Start demo cycle**, then start the printer and the furnace. Try **Pause** on the printer, **Simulate fault** on the furnace and let the mill finish. The activity list names the machine for each event.

Minimize the monitor to keep collecting readings. Closing its window stops the service and alerts. Closing Clinic Desk leaves the monitor running. One running monitor is shared by the Windows user. Settings and history normally live in %LOCALAPPDATA%\Oyudent\EquipmentPilot. The Hospital pilot has a separate shortcut on the administrator, linked dentist and lab home screens. It displays a status summary only. The standalone program is accessible to the Windows user.

### Phone alerts

Both channels start off. Each can be turned on or disconnected independently.

* **Wi-Fi display** — On the same trusted private network, choose the lab PC address and **Pair a phone**. Scan the one-use QR within five minutes. Keep the phone display awake and the page open. Enable sound if desired. This read-only display receives current readings, device names, run IDs and recent activity over local HTTP. Keep patient details out of every field. It has no controls for operating the machines. **Disconnect phone** revokes access. Pair again after restarting the monitor.
* **Telegram** — For alerts while the phone display is off, use a dedicated bot from @BotFather. Enter its token only in the monitor's Telegram tab and choose **Pair Telegram**. Scan the Telegram QR and press **Start** in private chat, or send the displayed command privately to that bot. Keep the code private. Wait for the connected status. This enables internet access to Telegram for machine type, mode, event and time. Test a simulated cycle and check your private chat. **Disconnect Telegram** stops new alerts and removes the local pairing. Do not reuse a bot that another application polls or that has a webhook.

### Read an actual machine

Select the device, then **Machine settings** and **Read-only status file**. Supply a different local JSON file for each device. A vendor exporter or adapter must write these files. The monitor has no direct hardware driver and cannot start, stop or adjust a real machine.

Use **machine-example.json** as a format example. Its fixed date will become stale. The exporter should atomically replace its local file at least every 30 seconds and include a current ISO timestamp with a UTC offset. A reading more than 90 seconds old is unavailable. Use a unique non-patient runId for every cycle. Set status to idle, running, paused, complete or fault. Set progress between 0 and 100 and remaining in seconds. A completed run requires 100 percent with zero or omitted remaining time. Keep completion or fault readings available long enough to be observed.

## Developer checks

From the source directory run `node --test --test-isolation=none schedule.test.cjs demo.test.cjs secretary.test.cjs ../equipment-monitor/client.test.cjs`. For the service use a full Python 3.12 installation to run test_monitor.py and test_telegram.py from equipment-monitor. Rebuild with build.ps1 from the Windows checkout containing the staged Hospital desktop libraries and Python runtime. The accompanying Inter-OFL.txt files contain the font license.
