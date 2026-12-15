import 'package:flutter/material.dart';
import 'package:rabbit_core/rabbit_core.dart';
import 'package:url_launcher/url_launcher.dart';

/// The first screen of the Partner app: the logo, "Partner", the blue card with the thumbs-up man, and the two buttons.
/// Both buttons lead to the same sign-in with an emailed code: an email without an account gets one ([onLogin]).
class WelcomeScreen extends StatelessWidget {
  final VoidCallback onLogin;
  const WelcomeScreen({super.key, required this.onLogin});

  @override
  Widget build(BuildContext context) {
    final p = Pal.of(context);
    return Scaffold(
      backgroundColor: p.bg,
      body: Stack(
        children: [
          // soft wavy shapes behind everything
          Positioned.fill(child: CustomPaint(painter: _Waves(p))),
          SafeArea(
            child: LayoutBuilder(
              builder: (context, box) => SingleChildScrollView(
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: box.maxHeight),
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(22, 4, 22, 20),
                    child: Column(
                      children: [
                        const Align(
                          alignment: Alignment.centerRight,
                          child: Row(mainAxisSize: MainAxisSize.min, children: [ThemeButton(), LanguageButton()]),
                        ),
                        const SizedBox(height: 4),
                        const RabbitLogo(h: 52),
                        const SizedBox(height: 6),
                        Text('Partner', style: headStyle(p.hc, 40, height: 1.1)),
                        const SizedBox(height: 6),
                        Text(
                          tr('Work when you want. Get paid for every job.'),
                          textAlign: TextAlign.center,
                          style: bodyStyle(p.mute, 16, height: 1.35),
                        ),
                        const SizedBox(height: 56),
                        _Card(p: p),
                        const SizedBox(height: 26),
                        FilledButton(onPressed: onLogin, child: Text(tr('Log in'))),
                        const SizedBox(height: 12),
                        OutlinedButton(onPressed: onLogin, child: Text(tr('Join as a partner'))),
                        const SizedBox(height: 16),
                        Text(
                          tr('By continuing you agree to our Terms and Privacy Statement.'),
                          textAlign: TextAlign.center,
                          style: bodyStyle(p.mute, 12),
                        ),
                        TextButton(
                          onPressed: () =>
                              launchUrl(Uri.parse('$siteUrl/#privacy'), mode: LaunchMode.externalApplication),
                          child: Text(tr('Read the statement')),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The blue card. The man's head and shoulders rise above its top edge.
class _Card extends StatelessWidget {
  final Pal p;
  const _Card({required this.p});
  @override
  Widget build(BuildContext context) {
    return Stack(
      clipBehavior: Clip.none,
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.fromLTRB(20, 22, 130, 22),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [p.hdbg, p.dark ? p.hdbg : Brand.sky],
            ),
            borderRadius: BorderRadius.circular(26),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                tr('Pick jobs near you'),
                style: headStyle(Colors.white, 21, height: 1.15),
              ),
              const SizedBox(height: 8),
              Text(
                tr('Slide to accept, do the job, and get paid. Cash or card jobs, you choose.'),
                style: bodyStyle(Colors.white, 14, height: 1.35),
              ),
            ],
          ),
        ),
        Positioned(
          right: 8,
          bottom: 0,
          top: -46,
          child: Image.asset('assets/man.png', package: Brand.pkg, fit: BoxFit.contain, alignment: Alignment.bottomCenter),
        ),
      ],
    );
  }
}

class _Waves extends CustomPainter {
  final Pal p;
  const _Waves(this.p);
  @override
  void paint(Canvas canvas, Size size) {
    final a = Paint()..color = p.royal.withValues(alpha: p.dark ? .12 : .07);
    final b = Paint()..color = Brand.sky.withValues(alpha: p.dark ? .10 : .08);
    final top = Path()
      ..moveTo(0, 0)
      ..lineTo(size.width, 0)
      ..lineTo(size.width, size.height * .16)
      ..quadraticBezierTo(size.width * .62, size.height * .27, size.width * .3, size.height * .15)
      ..quadraticBezierTo(size.width * .1, size.height * .09, 0, size.height * .14)
      ..close();
    canvas.drawPath(top, a);
    final bottom = Path()
      ..moveTo(0, size.height)
      ..lineTo(size.width, size.height)
      ..lineTo(size.width, size.height * .86)
      ..quadraticBezierTo(size.width * .7, size.height * .8, size.width * .4, size.height * .9)
      ..quadraticBezierTo(size.width * .15, size.height * .96, 0, size.height * .9)
      ..close();
    canvas.drawPath(bottom, b);
    canvas.drawCircle(Offset(size.width * .92, size.height * .52), size.width * .22, a);
  }

  @override
  bool shouldRepaint(covariant _Waves old) => old.p.dark != p.dark;
}
