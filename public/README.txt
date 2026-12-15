MAHAD COURSE PLAYER
===================

This is a local, dark-themed course-player website built from the four eMahad HTML pages supplied:
- Lugha Class: 32 recordings
- Sarf Class: 40 recordings
- Nahw Class: 29 recordings
- Fiqh Class: 17 recordings
Total: 118 recordings

RUN ON WINDOWS
--------------
1. Extract the ZIP file to a folder (for example, Desktop\Mahad_Course_Player).
2. Open the extracted folder.
3. Double-click index.html. Chrome or Edge should open the library.
4. Select a lesson from the left sidebar. Sign in to eMahad in the same browser if prompted.

PLAYER AND FULL SCREEN
----------------------
- The main player embeds the original eMahad recording page.
- Click “Full screen” above the player to expand the entire player area to full screen.
- If the embedded recording does not load, use “Open original video” or “Open on eMahad”.
- Some websites block iframe embedding; that restriction cannot be bypassed by this local site.
- Automatic next-video playback cannot be detected reliably because eMahad's player is hosted on another domain. Use Previous/Next instead.

PROGRESS
--------
Click “Mark as completed” under a lesson. Completion status, category progress, and overall progress save in this browser's local storage. They remain on this device/browser unless browser data is cleared. Progress is not synced between devices.

EDITING THE VIDEO LIST
----------------------
The video data is separate from the website code:
- videos.js is the data file loaded by the website when opened directly from disk.
- videos.json is a readable JSON copy for editing, importing, or backup.

To add a video:
1. Open videos.js in Notepad or another text editor.
2. Find the window.MAHAD_LIBRARY object and its "videos" array.
3. Add a new object inside the array, separated from neighboring objects by commas. Use this structure:
   {"id":"unique-id","title":"Original video title","description":"Optional notes","date":"Optional date","durationMinutes":45,"url":"https://example.com/video","category":"New or existing category"}
4. Save videos.js and reload index.html.
5. Also update videos.json if you want the readable backup to match.

To remove a video, delete its object from the videos array in videos.js (and from videos.json if maintaining the backup).
To organize videos, change the category value. Categories are created automatically from the category names in the data. The order in the videos array controls the order shown in the sidebar and Previous/Next navigation.

The website uses no paid services, API keys, server, or database. It is designed to open locally in Windows browsers.

Sidebar labels: Each recording is listed by its recording date. The main player continues to show the original recording title.
