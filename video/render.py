"""Render player.html scenes to MP4.  Usage: python render.py overview|tour [fps] [--durs 5,11,...] [--audio file] [--frames-only t1,t2]"""
import json, os, shutil, subprocess, sys
from playwright.sync_api import sync_playwright
import imageio_ffmpeg
HERE = os.path.dirname(os.path.abspath(__file__))
v = sys.argv[1]; fps = int(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2].isdigit() else 25
args = sys.argv
durs = args[args.index('--durs') + 1] if '--durs' in args else ''
audio = args[args.index('--audio') + 1] if '--audio' in args else ''
probe = [float(x) for x in args[args.index('--frames-only') + 1].split(',')] if '--frames-only' in args else None
boxes = json.load(open(os.path.join(HERE, 'shots', 'boxes.json')))
frames = os.path.join(HERE, 'out', f'frames_{v}'); shutil.rmtree(frames, ignore_errors=True); os.makedirs(frames)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--allow-file-access-from-files'])
    pg = b.new_page(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
    pg.add_init_script(f'window.BOXES = {json.dumps(boxes)};')
    pg.goto('file://' + os.path.join(HERE, 'player.html') + f'?v={v}' + (f'&durs={durs}' if durs else ''))
    pg.evaluate('window.preload()'); pg.wait_for_timeout(300)
    total = pg.evaluate('window.DURATION')
    times = probe if probe is not None else [i / fps for i in range(int(total * fps))]
    for i, t in enumerate(times):
        pg.evaluate(f'window.render({t})')
        pg.screenshot(path=os.path.join(frames, f'{i:05d}.jpg'), type='jpeg', quality=92)
        if i % 250 == 0: print(f'{v}: frame {i}/{len(times)}', flush=True)
    b.close()
if probe is not None:
    print('probe frames in', frames); sys.exit()
ff = imageio_ffmpeg.get_ffmpeg_exe()
out = os.path.join(HERE, 'out', f'voice_bot_tester_{v}' + ('_with_audio' if audio else '') + '.mp4')
cmd = [ff, '-y', '-framerate', str(fps), '-i', os.path.join(frames, '%05d.jpg')]
if audio: cmd += ['-i', audio, '-c:a', 'aac', '-b:a', '192k', '-shortest']
cmd += ['-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]
subprocess.run(cmd, check=True, capture_output=True)
shutil.rmtree(frames)
print('wrote', out, f'{total:.1f}s')
