import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import 'api.dart';
import 'app_state.dart';
import 'i18n.dart';
import 'theme.dart';

/// Building blocks of the Partner design, used by both apps: cards, pills, the slide button, bottom sheets, photos.

/// The RabbitOTG logo (transparent, from the brand kit). [h] is its height.
class RabbitLogo extends StatelessWidget {
  final double h;
  const RabbitLogo({super.key, this.h = 44});
  @override
  Widget build(BuildContext context) => Image.asset('assets/logo-t.png', package: Brand.pkg, height: h);
}

/// Only the rabbit (brand kit icon).
class RabbitMark extends StatelessWidget {
  final double h;
  const RabbitMark({super.key, this.h = 64});
  @override
  Widget build(BuildContext context) => Image.asset('assets/rabbit-icon.png', package: Brand.pkg, height: h);
}

/// A white (dark: navy) rounded card with an optional tap.
class RCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final Color? color;
  const RCard({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.onTap, this.color});
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final box = Container(
      padding: padding,
      decoration: BoxDecoration(
        color: color ?? p.card,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: p.line),
        boxShadow: p.dark
            ? null
            : const [BoxShadow(color: Color(0x0F05326B), blurRadius: 14, offset: Offset(0, 5))],
      ),
      child: child,
    );
    if (onTap == null) return box;
    return Material(
      color: Colors.transparent,
      child: InkWell(borderRadius: BorderRadius.circular(20), onTap: onTap, child: box),
    );
  }
}

/// A small coloured label ("Cash", "Accepted").
class Pill extends StatelessWidget {
  final String text;
  final Color? color;
  final IconData? icon;
  const Pill(this.text, {super.key, this.color, this.icon});
  @override
  Widget build(BuildContext context) {
    final c = color ?? Pal.of(context).royal;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: c.withValues(alpha: .13), borderRadius: BorderRadius.circular(20)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[Icon(icon, size: 13, color: c), const SizedBox(width: 4)],
          Flexible(
            child: Text(text, style: bodyStyle(c, 12.5, weight: FontWeight.w700), overflow: TextOverflow.ellipsis),
          ),
        ],
      ),
    );
  }
}

/// A heading above a group of cards.
class SectionTitle extends StatelessWidget {
  final String text;
  final Widget? trailing;
  const SectionTitle(this.text, {super.key, this.trailing});
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(4, 18, 4, 10),
    child: Row(
      children: [
        Expanded(child: Text(text, style: headStyle(Pal.of(context).ink, 18))),
        if (trailing != null) trailing!,
      ],
    ),
  );
}

/// Opens a bottom sheet that moves up with the keyboard. [builder] gets the sheet's own context (use it to pop).
Future<T?> showAppSheet<T>(BuildContext context, Widget Function(BuildContext) builder) => showModalBottomSheet<T>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  showDragHandle: true,
  builder: (c) => Padding(
    padding: EdgeInsets.only(bottom: MediaQuery.of(c).viewInsets.bottom),
    child: builder(c),
  ),
);

/// "Slide to accept": drag the white button to the end. [onConfirm] runs once; the button comes back afterwards.
class SlideToConfirm extends StatefulWidget {
  final String label;
  final Future<void> Function() onConfirm;
  final bool enabled;
  const SlideToConfirm({super.key, required this.label, required this.onConfirm, this.enabled = true});
  @override
  State<SlideToConfirm> createState() => _SlideToConfirmState();
}

class _SlideToConfirmState extends State<SlideToConfirm> {
  double x = 0;
  bool busy = false;
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return LayoutBuilder(
      builder: (context, box) {
        const h = 60.0, knob = 52.0;
        final max = (box.maxWidth - knob - 8).clamp(1.0, 10000.0).toDouble();
        return Opacity(
          opacity: widget.enabled ? 1 : .5,
          child: Container(
            height: h,
            decoration: BoxDecoration(color: p.btn, borderRadius: BorderRadius.circular(h / 2)),
            child: Stack(
              children: [
                Center(
                  child: Padding(
                    padding: const EdgeInsets.only(left: knob),
                    child: Text(widget.label, style: headStyle(Colors.white, 15, weight: FontWeight.w700)),
                  ),
                ),
                Positioned(
                  left: 4 + x,
                  top: 4,
                  child: GestureDetector(
                    onHorizontalDragUpdate: widget.enabled && !busy
                        ? (d) => setState(() => x = (x + d.delta.dx).clamp(0.0, max).toDouble())
                        : null,
                    onHorizontalDragEnd: widget.enabled && !busy
                        ? (_) async {
                            if (x < max * .85) {
                              setState(() => x = 0);
                              return;
                            }
                            setState(() {
                              x = max;
                              busy = true;
                            });
                            try {
                              await widget.onConfirm();
                            } finally {
                              if (mounted) {
                                setState(() {
                                  busy = false;
                                  x = 0;
                                });
                              }
                            }
                          }
                        : null,
                    child: Container(
                      width: knob,
                      height: knob,
                      decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
                      child: busy
                          ? Padding(
                              padding: const EdgeInsets.all(14),
                              child: CircularProgressIndicator(strokeWidth: 2.5, color: p.btn),
                            )
                          : Icon(Icons.chevron_right_rounded, color: p.btn, size: 32),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// A round profile picture from the server, or the first letter of the name when there is none.
class PhotoView extends StatelessWidget {
  final String? photoId;
  final String name;
  final double size;
  const PhotoView({super.key, required this.photoId, required this.name, this.size = 48});
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    final api = context.read<AppState>().api;
    final letter = Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: p.ice, shape: BoxShape.circle),
      child: Text(
        name.trim().isEmpty ? '?' : name.trim().substring(0, 1).toUpperCase(),
        style: headStyle(p.royal, size * .42),
      ),
    );
    if (photoId == null) return letter;
    return ClipOval(
      child: Image.network(
        api.photoUrl(photoId!),
        headers: api.photoHeaders,
        width: size,
        height: size,
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => letter,
      ),
    );
  }
}

/// A square picture of a task photo (tap to open it bigger).
class TaskPhoto extends StatelessWidget {
  final String id;
  final double size;
  final VoidCallback? onDelete;
  const TaskPhoto({super.key, required this.id, this.size = 84, this.onDelete});
  @override
  Widget build(BuildContext context) {
    final api = context.read<AppState>().api;
    Widget img(double s) => Image.network(
      api.photoUrl(id),
      headers: api.photoHeaders,
      width: s,
      height: s,
      fit: BoxFit.cover,
      errorBuilder: (_, _, _) => Container(width: s, height: s, color: Pal.of(context).ice),
    );
    return GestureDetector(
      onTap: () => showDialog(
        context: context,
        builder: (c) => Dialog(
          clipBehavior: Clip.antiAlias,
          child: InteractiveViewer(child: Image.network(api.photoUrl(id), headers: api.photoHeaders)),
        ),
      ),
      child: Stack(
        children: [
          ClipRRect(borderRadius: BorderRadius.circular(14), child: img(size)),
          if (onDelete != null)
            Positioned(
              right: 2,
              top: 2,
              child: GestureDetector(
                onTap: onDelete,
                child: const CircleAvatar(
                  radius: 11,
                  backgroundColor: Colors.black54,
                  child: Icon(Icons.close, size: 14, color: Colors.white),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Lets the user pick a picture from the gallery or camera, shrinks it, and returns it as base64 for the server
/// (the server accepts up to about 220 KB). Returns null when cancelled.
Future<String?> pickPhotoBase64(BuildContext context) async {
  final source = await showAppSheet<ImageSource>(
    context,
    (c) => SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          ListTile(
            leading: const Icon(Icons.photo_library_outlined),
            title: Text(tr('Choose from gallery')),
            onTap: () => Navigator.pop(c, ImageSource.gallery),
          ),
          ListTile(
            leading: const Icon(Icons.photo_camera_outlined),
            title: Text(tr('Take a photo')),
            onTap: () => Navigator.pop(c, ImageSource.camera),
          ),
          const SizedBox(height: 8),
        ],
      ),
    ),
  );
  if (source == null) return null;
  for (final (side, q) in [(720.0, 72), (480.0, 55), (320.0, 45)]) {
    final f = await ImagePicker().pickImage(source: source, maxWidth: side, maxHeight: side, imageQuality: q);
    if (f == null) return null;
    final b64 = base64Encode(await f.readAsBytes());
    if (b64.length <= 290000) return b64;
  }
  throw const ApiException('invalid_photo');
}

/// A themed light / dark / auto switch in the top bar.
class ThemeButton extends StatelessWidget {
  const ThemeButton({super.key});
  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>();
    return PopupMenuButton<ThemeMode>(
      tooltip: tr('Appearance'),
      icon: Icon(
        s.themeMode == ThemeMode.dark
            ? Icons.dark_mode_outlined
            : s.themeMode == ThemeMode.light
            ? Icons.light_mode_outlined
            : Icons.brightness_auto_outlined,
      ),
      onSelected: s.setThemeMode,
      itemBuilder: (_) => [
        CheckedPopupMenuItem(value: ThemeMode.system, checked: s.themeMode == ThemeMode.system, child: Text(tr('Auto'))),
        CheckedPopupMenuItem(value: ThemeMode.light, checked: s.themeMode == ThemeMode.light, child: Text(tr('Light'))),
        CheckedPopupMenuItem(value: ThemeMode.dark, checked: s.themeMode == ThemeMode.dark, child: Text(tr('Dark'))),
      ],
    );
  }
}

/// A row in a menu list: icon, title, optional subtitle, chevron.
class MenuTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? subtitle;
  final VoidCallback? onTap;
  final Widget? trailing;
  const MenuTile({super.key, required this.icon, required this.title, this.subtitle, this.onTap, this.trailing});
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return ListTile(
      onTap: onTap,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 2),
      leading: Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(color: p.ice, borderRadius: BorderRadius.circular(12)),
        child: Icon(icon, color: p.royal, size: 21),
      ),
      title: Text(title, style: headStyle(p.ink, 15, weight: FontWeight.w700)),
      subtitle: subtitle == null ? null : Text(subtitle!, style: bodyStyle(p.mute, 13)),
      trailing: trailing ?? (onTap == null ? null : Icon(Icons.chevron_right_rounded, color: p.mute)),
    );
  }
}

/// A big money or number figure with a small label under it.
class Figure extends StatelessWidget {
  final String value, label;
  final Color? color;
  const Figure(this.value, this.label, {super.key, this.color});
  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(value, style: headStyle(color ?? p.ink, 24)),
        const SizedBox(height: 2),
        Text(label, style: bodyStyle(p.mute, 12.5)),
      ],
    );
  }
}

/// Repeats [load] every [every] while the screen is open (used for small live updates).
mixin Polling<T extends StatefulWidget> on State<T> {
  Timer? _poll;
  void startPolling(Duration every, VoidCallback f) {
    _poll?.cancel();
    _poll = Timer.periodic(every, (_) {
      if (mounted) f();
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }
}
