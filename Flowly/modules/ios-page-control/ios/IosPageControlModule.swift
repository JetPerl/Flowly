import ExpoModulesCore
import UIKit

public final class IosPageControlModule: Module {
  public func definition() -> ModuleDefinition {
    Name("IosPageControl")

    View(IosPageControlView.self) {
      Prop("numberOfPages") { (view: IosPageControlView, count: Int) in
        view.setNumberOfPages(count)
      }

      Prop("currentPage") { (view: IosPageControlView, page: Int) in
        view.setCurrentPage(page)
      }

      Prop("currentPageIndicatorTintColor") { (view: IosPageControlView, color: UIColor?) in
        view.setCurrentPageIndicatorTintColor(color)
      }

      Prop("pageIndicatorTintColor") { (view: IosPageControlView, color: UIColor?) in
        view.setPageIndicatorTintColor(color)
      }

      Prop("indicatorScale") { (view: IosPageControlView, scale: CGFloat?) in
        view.setIndicatorScale(scale ?? 0.78)
      }

      Events("onPageChange")
    }
  }
}

