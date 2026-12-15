import {
  ArrowRightIcon,
  CalendarIcon,
  ChatBubbleIcon,
  CheckCircledIcon,
  CheckIcon,
  GlobeIcon,
  HomeIcon,
  LayersIcon,
  ListBulletIcon,
  MixIcon,
  PaperPlaneIcon,
  QuoteIcon,
  Share2Icon,
} from '@radix-ui/react-icons';
import {
  Box,
  Button,
  Card,
  Container,
  Flex,
  Grid,
  Heading,
  Section,
  Text,
  Link as TextLink,
} from '@radix-ui/themes';
import { useCallback, useEffect, useId, useRef } from 'react';
import { Link } from 'wouter';
import { useCurrentUser } from '../Auth/hooks';
import { useBoundStore } from '../data/store';
import imgUrl from '../logo/ikuyo.svg';
import { DocTitle } from '../Nav/DocTitle';
import { pageTitle } from '../Nav/pageMeta';
import {
  landingAiAgentSectionId,
  RouteLanding,
  RouteLogin,
  RouteTrips,
  RouteTripsPublic,
} from '../Routes/routes';
import { useRouteSnapshot } from '../Routes/TransitionRouter';
import ScreenshotTripCommentAvif from './assets/ScreenshotTripComment_resized.avif';
import ScreenshotTripComment from './assets/ScreenshotTripComment_resized.png';
import ScreenshotTripCommentWebp from './assets/ScreenshotTripComment_resized.webp';
import ScreenshotTripExpenseAvif from './assets/ScreenshotTripExpense_resized.avif';
import ScreenshotTripExpense from './assets/ScreenshotTripExpense_resized.png';
import ScreenshotTripExpenseWebp from './assets/ScreenshotTripExpense_resized.webp';
import ScreenshotTripHomeAvif from './assets/ScreenshotTripHome_resized.avif';
import ScreenshotTripHome from './assets/ScreenshotTripHome_resized.png';
import ScreenshotTripHomeWebp from './assets/ScreenshotTripHome_resized.webp';
import ScreenshotTripListAvif from './assets/ScreenshotTripList_resized.avif';
import ScreenshotTripList from './assets/ScreenshotTripList_resized.png';
import ScreenshotTripListWebp from './assets/ScreenshotTripList_resized.webp';
import ScreenshotTripMapAvif from './assets/ScreenshotTripMap_resized.avif';
import ScreenshotTripMap from './assets/ScreenshotTripMap_resized.png';
import ScreenshotTripMapWebp from './assets/ScreenshotTripMap_resized.webp';
import ScreenshotTripTimetableAvif from './assets/ScreenshotTripTimetable_resized.avif';
import ScreenshotTripTimetable from './assets/ScreenshotTripTimetable_resized.png';
import ScreenshotTripTimetableWebp from './assets/ScreenshotTripTimetable_resized.webp';
import s from './PageLanding.module.css';

const EXAMPLE_TRIP_ID = '2617cd98-a229-45d4-9617-5265d52317cd';
const AI_AGENT_GUIDE = '/ai-agent.md';
const AI_AGENT_GUIDE_URL = `https://ikuyo.kenrick95.org${AI_AGENT_GUIDE}`;
const AI_AGENT_PROMPT_START =
  'Help me connect Ikuyo to this AI agent. Follow the setup guide at ';
const AI_AGENT_PROMPT_END = ' and tell me if I need to change any settings.';

export default PageLanding;

export function PageLanding() {
  const currentUser = useCurrentUser();
  const idFeatures = useId();

  const handleLearnMore = useCallback(() => {
    // Scroll to the features section
    const featuresSection = document.getElementById(idFeatures);
    if (featuresSection) {
      featuresSection.scrollIntoView({ behavior: 'smooth' });
    }
  }, [idFeatures]);

  return (
    <Box>
      <DocTitle title={pageTitle(RouteLanding.routePath)} />
      {/* Hero Section */}
      <Section size="3" className={s.heroSection}>
        <Container size="3">
          <Flex direction="column" align="center" gap="6" py="9">
            <Flex align="center" gap="3">
              <img src={imgUrl} className={s.logo} alt="Ikuyo Logo" />
              <Heading size="9" weight="bold" className={s.logoText}>
                Ikuyo<span className={s.logoTextExclamation}>!</span>
              </Heading>
            </Flex>

            <Heading size="7" align="center" className={s.heroHeading}>
              Plan your perfect trip with friends and family
            </Heading>

            <Text size="4" align="center" className={s.heroHeadingSubtitle}>
              The collaborative travel planning app that makes organizing group
              trips effortless
            </Text>

            <Flex gap="3" wrap="wrap" justify="center">
              {currentUser ? (
                // Already logged in
                <>
                  <Button size="4" asChild>
                    <Link to={RouteTrips.asRootRoute()}>
                      View My Trips <ArrowRightIcon />
                    </Link>
                  </Button>
                  <Button size="4" variant="outline" asChild>
                    <Link to={RouteTripsPublic.asRootRoute()}>
                      Explore Public Trips
                    </Link>
                  </Button>
                </>
              ) : (
                <>
                  <Button size="4" asChild>
                    <Link to={RouteLogin.asRootRoute()}>
                      Get Started <ArrowRightIcon />
                    </Link>
                  </Button>
                  <Button size="4" variant="outline" onClick={handleLearnMore}>
                    Learn More
                  </Button>
                </>
              )}
            </Flex>
          </Flex>
        </Container>
      </Section>
      {/* Features Section */}
      <Section id={idFeatures} size="3">
        <Container size="3">
          <Flex direction="column" gap="8">
            <Box className={s.featuresHeading}>
              <Heading size="7" mb="3">
                Everything you need for trip planning
              </Heading>
              <Text size="4" color="gray">
                From initial planning to expense tracking, Ikuyo has you covered
              </Text>
            </Box>
            <Grid columns={{ initial: '1', sm: '2', md: '3' }} gap="6">
              <Card>
                <Flex direction="column" gap="3" p="4">
                  <Box className={s.iconBox}>
                    <CalendarIcon width="32" height="32" />
                  </Box>
                  <Heading size="4">Activity Planning</Heading>
                  <Text color="gray">
                    Schedule activities with precise times and locations.
                    Visualize your itinerary on an interactive timetable that
                    shows overlapping events so you can optimize your schedules.
                  </Text>
                </Flex>
              </Card>
              <Card>
                <Flex direction="column" gap="3" p="4">
                  <Box className={s.iconBox}>
                    <HomeIcon width="32" height="32" />
                  </Box>
                  <Heading size="4">Accommodation Management</Heading>
                  <Text color="gray">
                    Organize your accommodations with check-in/check-out times,
                    contact details, and location mapping for easy navigation.
                  </Text>
                </Flex>
              </Card>
              <Card>
                <Flex direction="column" gap="3" p="4">
                  <Box className={s.iconBox}>
                    <ListBulletIcon width="32" height="32" />
                  </Box>
                  <Heading size="4">Expense Tracking</Heading>
                  <Text color="gray">
                    Track expenses in multiple currencies. Keep tabs on your
                    trip spending so you can split costs among group members
                    (future feature).
                  </Text>
                </Flex>
              </Card>
              <Card>
                <Flex direction="column" gap="3" p="4">
                  <Box className={s.iconBox}>
                    <GlobeIcon width="32" height="32" />
                  </Box>
                  <Heading size="4">Interactive Maps</Heading>
                  <Text color="gray">
                    View all your activities and accommodations on an
                    interactive map. Get a visual overview of your trip
                    geography and plan efficient routes.
                  </Text>
                </Flex>
              </Card>
              <Card>
                <Flex direction="column" gap="3" p="4">
                  <Box className={s.iconBox}>
                    <Share2Icon width="32" height="32" />
                  </Box>
                  <Heading size="4">Collaborative Planning</Heading>
                  <Text color="gray">
                    Invite friends and family to collaborate on trip planning.
                    Share itineraries and make group decisions together in
                    real-time.
                  </Text>
                </Flex>
              </Card>
              <Card>
                <Flex direction="column" gap="3" p="4">
                  <Box className={s.iconBox}>
                    <MixIcon width="32" height="32" />
                  </Box>
                  <Heading size="4">Multiple Views</Heading>
                  <Text color="gray">
                    Switch between overview, timetable, list, and map views to
                    see your trip from different perspectives and find the
                    planning style that works best.
                  </Text>
                </Flex>
              </Card>
              <Card>
                <Flex direction="column" gap="3" p="4">
                  <Box className={s.iconBox}>
                    <CheckCircledIcon width="32" height="32" />
                  </Box>
                  <Heading size="4">Task Management</Heading>
                  <Text color="gray">
                    Keep a shared to-do list for your trip. Assign, prioritize,
                    and tick off tasks so nothing slips through the cracks.
                  </Text>
                </Flex>
              </Card>
              <Card>
                <Flex direction="column" gap="3" p="4">
                  <Box className={s.iconBox}>
                    <ChatBubbleIcon width="32" height="32" />
                  </Box>
                  <Heading size="4">Trip Discussion</Heading>
                  <Text color="gray">
                    Leave comments and chat with your travel companions right
                    alongside your itinerary, keeping every decision in one
                    place.
                  </Text>
                </Flex>
              </Card>
              <Card>
                <Flex direction="column" gap="3" p="4">
                  <Box className={s.iconBox}>
                    <LayersIcon width="32" height="32" />
                  </Box>
                  <Heading size="4">Day Plans</Heading>
                  <Text color="gray">
                    Bundle activities into themed day plans or macro plans, so
                    you can organize longer, multi-part experiences with ease.
                  </Text>
                </Flex>
              </Card>
              <Card>
                <Flex direction="column" gap="3" p="4">
                  <Box className={s.iconBox}>
                    <PaperPlaneIcon width="32" height="32" />
                  </Box>
                  <Heading size="4">Transport & Export</Heading>
                  <Text color="gray">
                    Log flights and trains, then export your itinerary to ICS
                    for your calendar or print a shareable copy.
                  </Text>
                </Flex>
              </Card>
            </Grid>
          </Flex>
        </Container>
      </Section>
      {/* How It Works Section */}
      <Section size="3" className={s.howItWorksSection}>
        <Container size="3">
          <Flex direction="column" gap="8">
            <Box className={s.howItWorksHeading}>
              <Heading size="7" mb="3">
                How it works
              </Heading>
              <Text size="4" color="gray">
                Get started with your trip planning in just a few simple steps
              </Text>
            </Box>
            <Grid columns={{ initial: '1', md: '3' }} gap="6">
              <Flex
                direction="column"
                align="center"
                gap="4"
                className={s.stepContainer}
              >
                <Box className={s.stepBox}>1</Box>
                <Heading size="4">Create Your Trip</Heading>
                <Text color="gray">
                  Set your destination, dates, and time zone. Add basic trip
                  information to get started with your itinerary planning.
                </Text>
                <Screenshot
                  src={ScreenshotTripHome}
                  avifSrc={ScreenshotTripHomeAvif}
                  webpSrc={ScreenshotTripHomeWebp}
                  linkTo={`~/trip/${EXAMPLE_TRIP_ID}/home`}
                  alt="Trip Home Screenshot"
                />
                <Screenshot
                  src={ScreenshotTripMap}
                  avifSrc={ScreenshotTripMapAvif}
                  webpSrc={ScreenshotTripMapWebp}
                  linkTo={`~/trip/${EXAMPLE_TRIP_ID}/map`}
                  alt="Trip Map Screenshot"
                />
              </Flex>

              <Flex
                direction="column"
                align="center"
                gap="4"
                className={s.stepContainer}
              >
                <Box className={s.stepBox}>2</Box>
                <Heading size="4">Plan Activities</Heading>
                <Text color="gray">
                  Add activities, accommodations, and day plans. Use the
                  interactive timetable to visualize your schedule and avoid
                  conflicts.
                </Text>
                <Screenshot
                  src={ScreenshotTripTimetable}
                  avifSrc={ScreenshotTripTimetableAvif}
                  webpSrc={ScreenshotTripTimetableWebp}
                  linkTo={`~/trip/${EXAMPLE_TRIP_ID}/timetable`}
                  alt="Trip Timetable Screenshot"
                />
                <Screenshot
                  src={ScreenshotTripList}
                  avifSrc={ScreenshotTripListAvif}
                  webpSrc={ScreenshotTripListWebp}
                  linkTo={`~/trip/${EXAMPLE_TRIP_ID}/list`}
                  alt="Trip List Screenshot"
                />
              </Flex>

              <Flex
                direction="column"
                align="center"
                gap="4"
                className={s.stepContainer}
              >
                <Box className={s.stepBox}>3</Box>
                <Heading size="4">Collaborate & Track</Heading>
                <Text color="gray">
                  Invite travel companions to collaborate on planning. Track
                  expenses and manage all trip details in one place.
                </Text>
                <Screenshot
                  src={ScreenshotTripExpense}
                  avifSrc={ScreenshotTripExpenseAvif}
                  webpSrc={ScreenshotTripExpenseWebp}
                  linkTo={`~/trip/${EXAMPLE_TRIP_ID}/expense`}
                  alt="Trip Expense Screenshot"
                />
                <Screenshot
                  src={ScreenshotTripComment}
                  avifSrc={ScreenshotTripCommentAvif}
                  webpSrc={ScreenshotTripCommentWebp}
                  linkTo={`~/trip/${EXAMPLE_TRIP_ID}/comment`}
                  alt="Trip Comment Screenshot"
                />
              </Flex>
            </Grid>
            <Flex justify="center" gap="4">
              <Button size="3" variant="outline" asChild>
                <Link to={`~/trip/${EXAMPLE_TRIP_ID}/home`}>
                  View Example Trip
                </Link>
              </Button>
              <Button size="3" variant="outline" asChild>
                <Link to={RouteTripsPublic.asRootRoute()}>
                  Explore Public Trips
                </Link>
              </Button>
            </Flex>
          </Flex>
        </Container>
      </Section>
      {/* Benefits Section */}
      <Section size="3">
        <Container size="3">
          <Flex direction="column" gap="6">
            <Heading size="7">Why choose Ikuyo?</Heading>
            <Grid columns={{ initial: '1', md: '2' }} gap="4">
              <Flex align="center" gap="3">
                <Box className={s.checkIcon}>
                  <CheckIcon width="20" height="20" />
                </Box>
                <Text size="4">
                  Real-time collaboration with travel companions
                </Text>
              </Flex>

              <Flex align="center" gap="3">
                <Box className={s.checkIcon}>
                  <CheckIcon width="20" height="20" />
                </Box>
                <Text size="4">
                  Visual timetable prevents scheduling conflicts
                </Text>
              </Flex>

              <Flex align="center" gap="3">
                <Box className={s.checkIcon}>
                  <CheckIcon width="20" height="20" />
                </Box>
                <Text size="4">Multi-currency expense tracking</Text>
              </Flex>

              <Flex align="center" gap="3">
                <Box className={s.checkIcon}>
                  <CheckIcon width="20" height="20" />
                </Box>
                <Text size="4">Interactive maps for location planning</Text>
              </Flex>

              <Flex align="center" gap="3">
                <Box className={s.checkIcon}>
                  <CheckIcon width="20" height="20" />
                </Box>
                <Text size="4">
                  Flexible viewing options (timetable, list, map)
                </Text>
              </Flex>

              <Flex align="center" gap="3">
                <Box className={s.checkIcon}>
                  <CheckIcon width="20" height="20" />
                </Box>
                <Text size="4">
                  Detailed accommodation and activity management
                </Text>
              </Flex>

              <Flex align="center" gap="3">
                <Box className={s.checkIcon}>
                  <CheckIcon width="20" height="20" />
                </Box>
                <Text size="4">
                  100%{' '}
                  <a
                    href="https://github.com/kenrick95/ikuyo"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    free and open source
                  </a>{' '}
                  - no hidden costs
                </Text>
              </Flex>
            </Grid>
          </Flex>
        </Container>
      </Section>
      <AiAgentSection />
      <Section size="3" aria-labelledby="testimonial-heading">
        <Container size="3">
          <Card size="4" className={s.benefitsCard}>
            <Flex direction="column" gap="4" p="6">
              <Box className={s.benefitsCardIcon}>
                <QuoteIcon width="48" height="48" />
              </Box>
              <Heading as="h2" size="5" id="testimonial-heading">
                Testimonial
              </Heading>
              <Text size="3" className={s.benefitsCardQuote}>
                "I put Ikuyo to the test for two trips... It is web-based, which
                is much better than a typical app—I can use a full-sized
                keyboard and screen, but still access it on mobile. It isn’t
                pushing deals or disguised as social media; it is just clean,
                simple, and without the clutter." &mdash;{' '}
                <a
                  href="https://blog.kenrick95.org/2025/06/ikuyo-plan-your-next-trip/#comment-491"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Luigi
                </a>
              </Text>
            </Flex>
          </Card>
        </Container>
      </Section>
      {/* CTA Section */}
      <Section size="3" className={s.ctaSection}>
        <Container size="3">
          <Flex direction="column" align="center" gap="6" py="8">
            <Heading size="7" className={s.ctaTitle}>
              Ready to plan your next adventure?
            </Heading>
            <Text size="4" weight="bold" className={s.ctaSubtitle}>
              Join travelers who trust Ikuyo to make their trip planning
              effortless and fun. Completely free!
            </Text>

            {currentUser ? (
              <Button size="4" variant="surface" asChild>
                <Link to={RouteTrips.asRootRoute()}>
                  View My Trips <ArrowRightIcon />
                </Link>
              </Button>
            ) : (
              <Button size="4" variant="surface" asChild>
                <Link to={RouteLogin.asRootRoute()}>
                  Start Planning Today <ArrowRightIcon />
                </Link>
              </Button>
            )}
          </Flex>
        </Container>
      </Section>
      {/* Footer */}
      <Section size="2" className={s.footer}>
        <Container size="3">
          <Flex justify="between" align="center" wrap="wrap" gap="4">
            <Flex align="center" gap="2">
              <img src={imgUrl} className={s.footerLogo} alt="Ikuyo Logo" />
              <Text size="3" weight="medium">
                Ikuyo!
              </Text>
            </Flex>

            <Flex gap="4" wrap="wrap">
              <Text size="2" asChild>
                <Link to="/privacy" className={s.footerLink}>
                  Privacy Policy
                </Link>
              </Text>
              <Text size="2" asChild>
                <Link to="/terms" className={s.footerLink}>
                  Terms of Service
                </Link>
              </Text>
              <Text size="2" asChild>
                <a
                  href="https://github.com/kenrick95/ikuyo"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={s.footerLink}
                >
                  Source Code (GitHub)
                </a>
              </Text>
            </Flex>
          </Flex>
        </Container>
      </Section>
    </Box>
  );
}

function AiAgentSection() {
  const publishToast = useBoundStore((state) => state.publishToast);
  const heading = useRef<HTMLHeadingElement>(null);
  const { hash } = useRouteSnapshot();

  useEffect(() => {
    if (hash === `#${landingAiAgentSectionId}`) {
      heading.current?.scrollIntoView();
      heading.current?.focus({ preventScroll: true });
    }
  }, [hash]);

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(
        AI_AGENT_PROMPT_START + AI_AGENT_GUIDE_URL + AI_AGENT_PROMPT_END,
      );
      publishToast({
        root: {},
        title: { children: 'Prompt copied' },
        close: {},
      });
    } catch {
      publishToast({
        root: {},
        title: { children: 'Could not copy the prompt' },
        description: { children: 'Select and copy the prompt manually.' },
        close: {},
      });
    }
  }

  return (
    <Section size="2" aria-labelledby={landingAiAgentSectionId}>
      <Container size="3" px={{ initial: '4', md: '0' }}>
        <Flex direction="column" gap="3">
          <Heading
            as="h2"
            size="5"
            id={landingAiAgentSectionId}
            ref={heading}
            tabIndex={-1}
          >
            Use in AI agent
          </Heading>
          <Text size="3" color="gray">
            Paste this prompt into ChatGPT, Claude, Gemini, or Meta Muse.
          </Text>
          <Flex
            className={s.aiAgentPrompt}
            direction={{ initial: 'column', sm: 'row' }}
            align={{ initial: 'start', sm: 'center' }}
            justify="between"
            gap="3"
            p="3"
          >
            <Text as="p" size="3" className={s.aiAgentPromptText}>
              {AI_AGENT_PROMPT_START}
              <TextLink href={AI_AGENT_GUIDE}>{AI_AGENT_GUIDE_URL}</TextLink>
              {AI_AGENT_PROMPT_END}
            </Text>
            <Button
              type="button"
              size="2"
              variant="outline"
              onClick={copyPrompt}
            >
              Copy prompt
            </Button>
          </Flex>
        </Flex>
      </Container>
    </Section>
  );
}

function Screenshot({
  src,
  webpSrc,
  avifSrc,
  alt,
  linkTo,
}: {
  src: string;
  webpSrc: string;
  avifSrc: string;
  alt: string;
  linkTo: string;
}) {
  return (
    <Link to={linkTo} className={s.screenshotLink}>
      <picture>
        <source srcSet={avifSrc} type="image/avif" />
        <source srcSet={webpSrc} type="image/webp" />
        <img src={src} className={s.screenshot} alt={alt} loading="lazy" />
      </picture>
    </Link>
  );
}
