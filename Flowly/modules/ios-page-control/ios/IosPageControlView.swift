import ExpoModulesCore
import UIKit

public final class IosPageControlView: ExpoView {
  let onPageChange = EventDispatcher()

  private let pageControl = UIPageControl()
  private var indicatorScale: CGFloat = 0.78
  private var desiredCurrentPage: Int = 0

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    backgroundColor = .clear
    clipsToBounds = true

    pageControl.backgroundColor = .clear
    pageControl.hidesForSinglePage = true
    if #available(iOS 14.0, *) {
      pageControl.backgroundStyle = .minimal
      pageControl.allowsContinuousInteraction = true
    }
    pageControl.addTarget(self, action: #selector(handleValueChanged), for: .valueChanged)
    addSubview(pageControl)
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    layoutPageControl()
  }

  private func layoutPageControl() {
    guard bounds.width > 0, bounds.height > 0 else { return }
    let scale = max(indicatorScale, 0.5)
    let horizontalInset: CGFloat = 4
    let visualWidth = max(bounds.width - horizontalInset * 2, 1)
    let maxVisiblePages = min(max(pageControl.numberOfPages, 1), 5)
    let maxFiveDotWidth = pageControl.size(forNumberOfPages: maxVisiblePages).width
    let unscaledWidth = maxFiveDotWidth > 0
      ? min(visualWidth / scale, maxFiveDotWidth)
      : visualWidth / scale
    let unscaledHeight = max(bounds.height / scale, 28)

    pageControl.transform = .identity
    pageControl.bounds = CGRect(x: 0, y: 0, width: unscaledWidth, height: unscaledHeight)
    pageControl.center = CGPoint(x: bounds.midX, y: bounds.midY)
    pageControl.transform = CGAffineTransform(scaleX: scale, y: scale)
  }

  @objc private func handleValueChanged() {
    desiredCurrentPage = pageControl.currentPage
    onPageChange(["page": pageControl.currentPage])
  }

  func setNumberOfPages(_ count: Int) {
    let clamped = max(count, 0)
    if pageControl.numberOfPages != clamped {
      pageControl.numberOfPages = clamped
      if clamped > 0 {
        pageControl.currentPage = min(desiredCurrentPage, clamped - 1)
      }
      setNeedsLayout()
    }
  }

  func setCurrentPage(_ page: Int) {
    desiredCurrentPage = max(page, 0)
    guard pageControl.numberOfPages > 0 else { return }
    let clamped = min(desiredCurrentPage, pageControl.numberOfPages - 1)
    if pageControl.currentPage != clamped {
      pageControl.currentPage = clamped
    }
  }

  func setCurrentPageIndicatorTintColor(_ color: UIColor?) {
    pageControl.currentPageIndicatorTintColor = color
  }

  func setPageIndicatorTintColor(_ color: UIColor?) {
    pageControl.pageIndicatorTintColor = color
  }

  func setIndicatorScale(_ scale: CGFloat) {
    let clamped = max(min(scale, 1.5), 0.5)
    if indicatorScale != clamped {
      indicatorScale = clamped
      setNeedsLayout()
    }
  }
}

