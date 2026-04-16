// State
let playlist = [];
let currentTrackIndex = -1;
let isPlaying = false;
let selectedIndices = new Set();
let playbackRate = 1.0;

// Audio Elements
const audio = new Audio();
audio.volume = 0.5;

// Web Audio API Elements
let audioCtx;
let analyser;
let source;
let dataArray;
let bufferLength;

// Canvas
const canvas = document.getElementById('audio-visualizer');
const canvasCtx = canvas.getContext('2d');

// DOM Elements
const appContainer = document.getElementById('app-container');
const dragOverlay = document.getElementById('drag-overlay');
const fileInput = document.getElementById('file-input');
const btnAddFile = document.getElementById('btn-add-file');
const btnDeleteSelected = document.getElementById('btn-delete-selected');
const playlistUl = document.getElementById('playlist-ul');

const cdWrapper = document.getElementById('cd-wrapper');
const cdCover = document.getElementById('cd-cover');
const trackTitle = document.getElementById('track-title');
const trackArtist = document.getElementById('track-artist');

const btnPlayPause = document.getElementById('btn-play-pause');
const playIcon = document.getElementById('play-icon');
const btnPrev = document.getElementById('btn-prev');
const btnNext = document.getElementById('btn-next');
const btnSpeed = document.getElementById('btn-speed');
const btnMute = document.getElementById('btn-mute');
const volumeIcon = document.getElementById('volume-icon');

const progressBar = document.getElementById('progress-bar');
const timeCurrent = document.getElementById('time-current');
const timeTotal = document.getElementById('time-total');
const volumeSlider = document.getElementById('volume-slider');

// Resize Canvas
function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// ========================
// Audio Visualizer
// ========================
function initAudio() {
    if (audioCtx) return; // already initialized
    
    // Create audio context
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioCtx.createAnalyser();
    
    // Connect audio element to analyser
    source = audioCtx.createMediaElementSource(audio);
    source.connect(analyser);
    analyser.connect(audioCtx.destination);
    
    // Analyser settings
    analyser.fftSize = 512;
    bufferLength = analyser.frequencyBinCount;
    dataArray = new Uint8Array(bufferLength);
    
    drawVisualizer();
}

function drawVisualizer() {
    requestAnimationFrame(drawVisualizer);
    
    if (!audioCtx) return;

    analyser.getByteFrequencyData(dataArray);
    
    canvasCtx.clearRect(0, 0, canvas.width, canvas.height);
    
    const centerX = canvas.width / 2;
    const centerY = (canvas.height / 2) - 50; // offset slightly up matching CD position
    const radius = 170; // slightly larger than CD
    
    canvasCtx.lineWidth = 3;
    
    // Draw circular bars
    const bars = bufferLength - 80; // skip the very high frequencies
    const step = (Math.PI * 2) / bars;
    
    for (let i = 0; i < bars; i++) {
        const amplitude = dataArray[i];
        if (amplitude === 0) continue;
        
        const barHeight = (amplitude / 255) * 150;
        
        const angle = i * step - Math.PI / 2;
        
        const x1 = centerX + Math.cos(angle) * radius;
        const y1 = centerY + Math.sin(angle) * radius;
        
        const x2 = centerX + Math.cos(angle) * (radius + barHeight);
        const y2 = centerY + Math.sin(angle) * (radius + barHeight);
        
        // Gradient color for bars
        const hue = (i / bars) * 200 + 200; // Purple to Blue spectrum
        canvasCtx.strokeStyle = `hsla(${hue}, 100%, 65%, ${amplitude / 255})`;
        
        canvasCtx.beginPath();
        canvasCtx.moveTo(x1, y1);
        canvasCtx.lineTo(x2, y2);
        canvasCtx.stroke();
    }
}

// ========================
// Playlist Management
// ========================

function handleFiles(files) {
    if (files.length === 0) return;
    
    const newFiles = Array.from(files).filter(file => file.type.startsWith('audio/'));
    
    newFiles.forEach(file => {
        const url = URL.createObjectURL(file);
        
        // Fallback names
        let name = file.name.replace(/\.[^/.]+$/, "");
        let artist = "Unknown Artist";
        
        const trackItem = {
            file: file,
            url: url,
            title: name,
            artist: artist,
            cover: null
        };
        
        const pushIndex = playlist.length;
        playlist.push(trackItem);
        
        // Extract metadata async
        const jsmediatags = window.jsmediatags;
        if (jsmediatags) {
            jsmediatags.read(file, {
                onSuccess: function(tag) {
                    const tags = tag.tags;
                    if (tags.title) trackItem.title = tags.title;
                    if (tags.artist) trackItem.artist = tags.artist;
                    
                    if (tags.picture) {
                        const data = tags.picture.data;
                        const format = tags.picture.format;
                        let base64String = "";
                        for (let i = 0; i < data.length; i++) {
                            base64String += String.fromCharCode(data[i]);
                        }
                        trackItem.cover = `data:${format};base64,${window.btoa(base64String)}`;
                    }
                    renderPlaylist();
                    
                    // Update UI if this is currently playing
                    if (currentTrackIndex === pushIndex) {
                        updatePlayerUI(trackItem);
                    }
                },
                onError: function(error) {
                    console.log('Error reading tags', error);
                }
            });
        }
    });

    renderPlaylist();
    
    // Auto play if it's the first track and not playing
    if (playlist.length > 0 && currentTrackIndex === -1) {
        playTrack(0);
    }
}

function renderPlaylist() {
    playlistUl.innerHTML = '';
    playlist.forEach((item, index) => {
        const li = document.createElement('li');
        li.className = 'playlist-item';
        if (index === currentTrackIndex) li.classList.add('playing-item');
        if (selectedIndices.has(index)) li.classList.add('selected');
        
        li.innerHTML = `
            <div class="item-info">
                <span class="item-title">${item.title}</span>
                <span class="item-artist">${item.artist}</span>
            </div>
        `;
        
        li.addEventListener('click', (e) => handlePlaylistClick(e, index));
        li.addEventListener('dblclick', () => playTrack(index));
        
        playlistUl.appendChild(li);
    });
}

let lastSelectedIndex = -1;

function handlePlaylistClick(e, index) {
    if (e.ctrlKey || e.metaKey) {
        if (selectedIndices.has(index)) {
            selectedIndices.delete(index);
        } else {
            selectedIndices.add(index);
        }
        lastSelectedIndex = index;
    } else if (e.shiftKey && lastSelectedIndex !== -1) {
        const start = Math.min(index, lastSelectedIndex);
        const end = Math.max(index, lastSelectedIndex);
        for (let i = start; i <= end; i++) {
            selectedIndices.add(i);
        }
    } else {
        selectedIndices.clear();
        selectedIndices.add(index);
        lastSelectedIndex = index;
    }
    renderPlaylist();
}

function deleteSelectedItems() {
    if (selectedIndices.size === 0) return;
    
    const indicesToDelete = Array.from(selectedIndices).sort((a, b) => b - a);
    let currentTrackDeleted = false;
    
    indicesToDelete.forEach(index => {
        // Free object url
        URL.revokeObjectURL(playlist[index].url);
        playlist.splice(index, 1);
        
        if (index === currentTrackIndex) {
            currentTrackDeleted = true;
        } else if (index < currentTrackIndex) {
            currentTrackIndex--;
        }
    });
    
    selectedIndices.clear();
    lastSelectedIndex = -1;
    
    if (currentTrackDeleted) {
        if (playlist.length > 0) {
            let nextIndex = currentTrackIndex;
            if (nextIndex >= playlist.length) nextIndex = 0;
            playTrack(nextIndex);
        } else {
            // Stop playback
            audio.pause();
            currentTrackIndex = -1;
            isPlaying = false;
            updatePlayPauseIcon();
            cdWrapper.classList.remove('playing');
            trackTitle.textContent = "Waiting for Music...";
            trackArtist.textContent = "Drag & Drop or Add files";
            cdCover.src = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400'><rect width='400' height='400' fill='%23111'/><circle cx='200' cy='200' r='60' fill='%23222'/></svg>";
        }
    }
    
    renderPlaylist();
}

// ========================
// Drag and Drop logic
// ========================

window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragOverlay.classList.remove('hidden');
    dragOverlay.classList.add('active');
});

dragOverlay.addEventListener('dragover', (e) => {
    e.preventDefault();
});

dragOverlay.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragOverlay.classList.remove('active');
    setTimeout(() => {
        if(!dragOverlay.classList.contains('active')) {
            dragOverlay.classList.add('hidden');
        }
    }, 300);
});

dragOverlay.addEventListener('drop', (e) => {
    e.preventDefault();
    dragOverlay.classList.remove('active');
    dragOverlay.classList.add('hidden');
    
    initAudio(); // Initialize audio context on user interaction
    
    if (e.dataTransfer.files) {
        handleFiles(e.dataTransfer.files);
    }
});

// File input
btnAddFile.addEventListener('click', () => {
    fileInput.click();
});

fileInput.addEventListener('change', (e) => {
    initAudio();
    handleFiles(e.target.files);
});

// Delete Key
window.addEventListener('keydown', (e) => {
    if (e.key === 'Delete') {
        deleteSelectedItems();
    }
});
btnDeleteSelected.addEventListener('click', deleteSelectedItems);


// ========================
// Audio Playback
// ========================

function playTrack(index) {
    if (index < 0 || index >= playlist.length) return;
    
    initAudio();
    
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
    
    currentTrackIndex = index;
    const item = playlist[index];
    
    audio.src = item.url;
    audio.playbackRate = playbackRate;
    audio.play();
    
    isPlaying = true;
    updatePlayPauseIcon();
    
    updatePlayerUI(item);
    renderPlaylist();
}

function updatePlayerUI(item) {
    trackTitle.textContent = item.title;
    trackArtist.textContent = item.artist;
    
    if (item.cover) {
        cdCover.src = item.cover;
    } else {
        // SVG Placeholder
        cdCover.src = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400'><rect width='400' height='400' fill='%23111'/><circle cx='200' cy='200' r='60' fill='%23222'/></svg>";
    }
    
    cdWrapper.classList.add('playing');
}

function playPause() {
    if (playlist.length === 0) return;
    initAudio();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    
    if (isPlaying) {
        audio.pause();
        isPlaying = false;
        cdWrapper.classList.remove('playing');
    } else {
        if (currentTrackIndex === -1) {
            playTrack(0);
        } else {
            audio.play();
            isPlaying = true;
            cdWrapper.classList.add('playing');
        }
    }
    updatePlayPauseIcon();
}

function playNext() {
    if (playlist.length === 0) return;
    let next = currentTrackIndex + 1;
    if (next >= playlist.length) next = 0; // wrap around
    playTrack(next);
}

function playPrev() {
    if (playlist.length === 0) return;
    if (audio.currentTime > 3) {
        audio.currentTime = 0; // restart if more than 3 seconds in
        return;
    }
    let prev = currentTrackIndex - 1;
    if (prev < 0) prev = playlist.length - 1;
    playTrack(prev);
}

function updatePlayPauseIcon() {
    if (isPlaying) {
        playIcon.classList.remove('fa-play');
        playIcon.classList.add('fa-pause');
        
        // Minor visual tweak: pause icon is centered differently than play triangle
        btnPlayPause.style.paddingLeft = '0'; 
    } else {
        playIcon.classList.remove('fa-pause');
        playIcon.classList.add('fa-play');
        btnPlayPause.style.paddingLeft = '4px';
    }
}

// Format time in M:SS
function formatTime(seconds) {
    if (isNaN(seconds)) return "0:00";
    const min = Math.floor(seconds / 60);
    const sec = Math.floor(seconds % 60);
    return `${min}:${sec.toString().padStart(2, '0')}`;
}

audio.addEventListener('timeupdate', () => {
    if (!isNaN(audio.duration)) {
        const percent = (audio.currentTime / audio.duration) * 100;
        progressBar.value = percent;
        timeCurrent.textContent = formatTime(audio.currentTime);
        timeTotal.textContent = formatTime(audio.duration);
    }
});

audio.addEventListener('ended', playNext);

progressBar.addEventListener('input', (e) => {
    if (playlist.length === 0 || isNaN(audio.duration)) return;
    const percent = e.target.value;
    audio.currentTime = (percent / 100) * audio.duration;
});

// Controls
btnPlayPause.addEventListener('click', playPause);
btnNext.addEventListener('click', playNext);
btnPrev.addEventListener('click', playPrev);

// Volume
volumeSlider.addEventListener('input', (e) => {
    audio.volume = e.target.value;
    updateVolumeIcon();
});

btnMute.addEventListener('click', () => {
    if (audio.muted) {
        audio.muted = false;
        volumeSlider.value = audio.volume;
    } else {
        audio.muted = true;
        volumeSlider.value = 0;
    }
    updateVolumeIcon();
});

function updateVolumeIcon() {
    volumeIcon.className = '';
    if (audio.muted || audio.volume === 0) {
        volumeIcon.className = 'fa-solid fa-volume-xmark';
    } else if (audio.volume < 0.5) {
        volumeIcon.className = 'fa-solid fa-volume-low';
    } else {
        volumeIcon.className = 'fa-solid fa-volume-high';
    }
}

// Speed Control
let speedOptions = [0.5, 1.0, 1.25, 1.5, 2.0];
let currentSpeedIndex = 1;

btnSpeed.addEventListener('click', () => {
    currentSpeedIndex = (currentSpeedIndex + 1) % speedOptions.length;
    playbackRate = speedOptions[currentSpeedIndex];
    audio.playbackRate = playbackRate;
    btnSpeed.textContent = playbackRate.toFixed(1) + 'x';
});

// Initialize volume icon sync
volumeSlider.value = audio.volume;
updateVolumeIcon();
