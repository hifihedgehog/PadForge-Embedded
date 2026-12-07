/* Plays one FF_RUMBLE effect on an evdev node, then removes it: the
 * control for a usbmon capture of what a pad's driver sends it.
 * Usage: ffpulse NODE MS STRONG WEAK */
#include <fcntl.h>
#include <linux/input.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
int main(int argc, char **argv)
{
    if (argc < 5) { fprintf(stderr, "usage: ffpulse NODE MS STRONG WEAK\n"); return 2; }
    int fd = open(argv[1], O_RDWR);
    if (fd < 0) { perror("open"); return 1; }
    struct ff_effect e;
    memset(&e, 0, sizeof e);
    e.type = FF_RUMBLE;
    e.id = -1;
    e.replay.length = (unsigned short)atoi(argv[2]);
    e.u.rumble.strong_magnitude = (unsigned short)strtol(argv[3], NULL, 0);
    e.u.rumble.weak_magnitude = (unsigned short)strtol(argv[4], NULL, 0);
    if (ioctl(fd, EVIOCSFF, &e) < 0) { perror("EVIOCSFF"); return 1; }
    struct input_event play;
    memset(&play, 0, sizeof play);
    play.type = EV_FF;
    play.code = (unsigned short)e.id;
    play.value = 1;
    if (write(fd, &play, sizeof play) != sizeof play) { perror("write"); return 1; }
    printf("effect %d played\n", e.id);
    usleep((useconds_t)(atoi(argv[2]) + 200) * 1000);
    ioctl(fd, EVIOCRMFF, e.id);
    close(fd);
    return 0;
}
