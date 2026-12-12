package io.github.deepspacelive.android;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/**
 * Draws the still again now and then, so that it keeps up with the orbits: the system runs this about as often
 * as the choices say, when the battery is not low.
 */
public final class Refresh extends JobService {
  private static final int JOB = 1;
  private Painter painter;

  /** Asks for the redraws the choices call for, or for none. */
  static void schedule(Context context) {
    JobScheduler jobs = context.getSystemService(JobScheduler.class);
    Choices choices = new Choices(context);
    if (choices.live() || choices.redraw() == 0) {
      jobs.cancel(JOB);
      return;
    }
    long every = choices.redraw() * 3_600_000L;
    jobs.schedule(new JobInfo.Builder(JOB, new ComponentName(context, Refresh.class))
        .setPeriodic(every, every / 6)
        .setPersisted(true)
        .setRequiresBatteryNotLow(true)
        .build());
  }

  @Override
  public boolean onStartJob(JobParameters params) {
    if (new Choices(this).live()) return false;
    painter = Painter.paint(this, ok -> jobFinished(params, !ok));
    return true;
  }

  @Override
  public boolean onStopJob(JobParameters params) {
    if (painter != null) painter.cancel();
    return true;
  }
}
